import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ExternalLink } from 'lucide-react-native';

import { restaurantApi } from '@/api/services';
import { queryKeys } from '@/api/queryKeys';
import { Button, ConfirmDialog, EmptyState, Input, Sheet, Text, useToast } from '@/components/ui';
import { fiscalDraftHelp, fiscalSendMessage, PRA_PORTAL_URL, type FiscalDraft, type FiscalStatus } from '@/lib/fiscal';
import { orderLabel } from '@/lib/orderLabel';
import { useTheme } from '@/theme';
import { FiscalStateText } from './FiscalStateText';

const PAGE_SIZE = 20;

/**
 * The bills PRA has not confirmed, and what to do about each.
 *
 * Most rows look after themselves. The ones at the top do not: PRA may have
 * got the bill and its answer was lost, and sending that bill again files it
 * twice. So a person looks it up at PRA, and tells us which it was.
 */
export function FiscalDrafts({ status, format }: { status: FiscalStatus; format: (amount: number) => string }) {
  const theme = useTheme();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [busyId, setBusyId] = useState<string | null>(null);
  // The bill outlives the dialog, or its text would vanish while that closes.
  const [target, setTarget] = useState<FiscalDraft | null>(null);
  const [dialog, setDialog] = useState<'send' | 'confirm' | null>(null);
  const [number, setNumber] = useState('');

  const query = useInfiniteQuery({
    queryKey: queryKeys.fiscalDrafts(),
    initialPageParam: 0,
    queryFn: ({ pageParam }) => restaurantApi.fiscalDrafts({ skip: pageParam as number, take: PAGE_SIZE }),
    getNextPageParam: (last) => {
      const loaded = last.skip + last.items.length;
      return loaded < last.total ? loaded : undefined;
    },
  });
  const drafts = query.data?.pages.flatMap((p) => p.items) ?? [];

  /** Runs one change, says how it went, and reloads either way: someone else may have been faster. */
  const act = async (draft: FiscalDraft, change: () => Promise<{ ok: boolean; text: string }>) => {
    setBusyId(draft.id);
    try {
      const { ok, text } = await change();
      if (ok) toast.success(text);
      else toast.warning(text);
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not reach the server');
      return false;
    } finally {
      setBusyId(null);
      void queryClient.invalidateQueries({ queryKey: ['fiscal'] });
      void queryClient.invalidateQueries({ queryKey: ['restaurant'] });
    }
  };

  const send = (draft: FiscalDraft, notAtPra: boolean) =>
    act(draft, async () => fiscalSendMessage((await restaurantApi.sendFiscalInvoice(draft.id, notAtPra)).outcome));

  const ask = (draft: FiscalDraft, what: 'send' | 'confirm') => {
    setNumber('');
    setTarget(draft);
    setDialog(what);
  };

  const confirm = async (draft: FiscalDraft) => {
    const done = await act(draft, async () => {
      await restaurantApi.confirmFiscalInvoice(draft.id, number.trim());
      return { ok: true, text: 'PRA number saved' };
    });
    if (done) setDialog(null);
  };

  return (
    <View style={{ gap: 12 }}>
      <Text variant="caption" color="mutedForeground">
        Every printed bill goes to PRA by itself. The ones listed here are not confirmed yet.
      </Text>

      {query.isError ? (
        <Text variant="caption" style={{ color: theme.colors.destructive }}>
          {query.error instanceof Error ? query.error.message : 'Could not load the list.'}
        </Text>
      ) : drafts.length === 0 && !query.isLoading ? (
        <EmptyState
          icon={<CheckCircle2 size={28} color={theme.colors.success} />}
          title="PRA has every bill"
          description="Nothing to do here."
        />
      ) : (
        drafts.map((draft) => {
          const busy = busyId === draft.id;
          return (
            <View
              key={draft.id}
              style={[
                styles.card,
                {
                  borderRadius: theme.radius.md,
                  backgroundColor: theme.colors.card,
                  borderColor: theme.colors.border,
                },
              ]}
            >
              <View style={styles.head}>
                <Text variant="bodySemibold" style={{ flex: 1 }}>
                  {draft.type === 'credit' ? 'Cancellation of ' : ''}
                  {orderLabel({ orderSequence: draft.orderSequence, orderNumber: draft.orderNumber ?? undefined })}
                  {draft.tableName ? ` · ${draft.tableName}` : ''}
                </Text>
                <Text variant="bodySemibold">{format(draft.total)}</Text>
              </View>
              <FiscalStateText status={status} order={{ fiscalState: draft.status }} />
              <Text variant="caption">{fiscalDraftHelp(draft)}</Text>
              <Text variant="caption" color="mutedForeground">
                {format(draft.tax)} tax · {new Date(draft.createdAt).toLocaleString()} · bill {draft.usin}
                {draft.replaced ? ' · changed or cancelled since' : ''}
              </Text>

              {draft.status === 'unclear' ? (
                <View style={styles.actions}>
                  <Button
                    size="sm"
                    label="PRA has it"
                    disabled={busy}
                    onPress={() => ask(draft, 'confirm')}
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    label="PRA does not have it"
                    loading={busy}
                    onPress={() => ask(draft, 'send')}
                  />
                </View>
              ) : draft.waiting ? null : (
                <View style={styles.actions}>
                  <Button
                    size="sm"
                    variant="outline"
                    label={draft.status === 'rejected' ? 'Send again' : 'Send now'}
                    loading={busy}
                    onPress={() => void send(draft, false)}
                  />
                </View>
              )}
            </View>
          );
        })
      )}

      {query.hasNextPage ? (
        <Button
          variant="outline"
          label="Load more"
          loading={query.isFetchingNextPage}
          onPress={() => void query.fetchNextPage()}
        />
      ) : null}

      {drafts.some((d) => d.status === 'unclear') ? (
        <Button
          variant="ghost"
          size="sm"
          icon={<ExternalLink size={16} color={theme.colors.foreground} />}
          label="Open PRA, then IMS Fiscal Report"
          onPress={() => {
            Linking.openURL(PRA_PORTAL_URL).catch(() => toast.error('Could not open the browser'));
          }}
        />
      ) : null}

      <ConfirmDialog
        open={dialog === 'send'}
        title="Did you look for it at PRA?"
        description={
          target?.replaced
            ? `Only go on if bill ${target.usin} is not in PRA's IMS Fiscal Report. It was changed or cancelled since, so it will be closed and not sent.`
            : `Only go on if bill ${target?.usin} is not in PRA's IMS Fiscal Report. If PRA has it and it is sent again, the restaurant is taxed twice for it.`
        }
        confirmLabel={target?.replaced ? 'Not there, close it' : 'Not there, send it'}
        onConfirm={async () => {
          if (target) await send(target, true);
          setDialog(null);
        }}
        onDecline={() => setDialog(null)}
      />

      <Sheet
        open={dialog === 'confirm'}
        onClose={() => setDialog(null)}
        title="PRA invoice number"
        description={`Find bill ${target?.usin} (${format(target?.total ?? 0)}) in PRA's IMS Fiscal Report, and copy its invoice number here.`}
        footer={
          <Button
            label="Save"
            fullWidth
            disabled={!number.trim()}
            loading={!!target && busyId === target.id}
            onPress={() => {
              if (target) void confirm(target);
            }}
          />
        }
      >
        <Input
          label="Invoice number at PRA"
          value={number}
          onChangeText={setNumber}
          autoCapitalize="characters"
          autoCorrect={false}
          autoComplete="off"
        />
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, padding: 14, gap: 6 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
});
