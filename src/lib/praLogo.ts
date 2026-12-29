/**
 * The Punjab Revenue Authority's logo, for the bill of a restaurant that
 * reports to it: printed beside the QR code PRA's invoice is verified by.
 *
 * It is the stacked form restaurants print on their bills: the letters PRA
 * with the authority's name in a bar under them. Both parts are PRA's own
 * artwork (the logo on reg.pra.punjab.gov.pk, where the name sits to the
 * right of the letters), reduced to the black and white dots a thermal
 * printer prints. The name is white on black, and ink spreads on thermal
 * paper, so its strokes were kept a little heavier than a plain threshold
 * of the original gives.
 *
 * Two sizes, so the logo is about as tall as the code on either paper:
 * 198 x 170 dots (about 25 x 21 mm at 203 dpi) for 80 mm paper, and
 * 138 x 118 dots (about 17 x 15 mm) for 58 mm.
 *
 * The data below is generated; the same file is in POS-Frontend and
 * POS-Mobile (src/lib/praLogo.ts). Change both together.
 */
export interface PraLogo {
  width: number;
  height: number;
  /** One string of '0' and '1' per row of dots, the form the QR code already comes in. */
  rows: string[];
}

/** Rows packed as hex, most significant bit first, back to '0' and '1'. */
function unpack(hexRows: string[], width: number): string[] {
  return hexRows.map((hex) =>
    hex
      .split('')
      .map((digit) => parseInt(digit, 16).toString(2).padStart(4, '0'))
      .join('')
      .slice(0, width),
  );
}

const LARGE_HEX = [
  '3fff80fffffc0000fffe07ffffe000000003fffc3fffc00000',
  '7fffe1ffffff0003ffff8ffffff800000007ffffffffe00000',
  'fffff1ffffff0003ffff8ffffffc00000007fffffffff00000',
  'fffff0ffffff8003ffff87fffffc0000000ffffffffff00000',
  'ffffe07fffff8003ffff81fffffc0000000ffffe7ffff00000',
  'ffffe03fffff8003ffff81fffffe0000000ffffe3ffff00000',
  'ffffe01fffffc003ffff80fffffe0000000ffffe3ffff00000',
  'ffffe00fffffc003ffff807fffff0000000ffffe3ffff80000',
  'ffffe007ffffe003ffff803fffff0000001ffffc3ffff80000',
  'ffffe007ffffe003ffff801fffff0000001ffffc3ffff80000',
  'ffffe003ffffe003ffff801fffff8000001ffffc3ffff80000',
  'ffffe001ffffe003ffff800fffff8000001ffffc3ffff80000',
  'ffffe001fffff003ffff8007ffff8000001ffffc1ffffc0000',
  'ffffe000fffff003ffff8007ffff8000001ffff81ffffc0000',
  'ffffe0007ffff003ffff8003ffff8000003ffff81ffffc0000',
  'ffffe0007ffff803ffff8003ffffc000003ffff81ffffc0000',
  'ffffe0003ffff803ffff8001ffffc000003ffff80ffffc0000',
  'ffffe0003ffff803ffff8001ffffc000003ffff80ffffc0000',
  'ffffe0003ffffc03ffff8001ffffe000003ffff00ffffc0000',
  'ffffe0001ffffc03ffff8000ffffe000003ffff00ffffc0000',
  'ffffe0001ffffc03ffff8000ffffe000007ffff00ffffe0000',
  'ffffe0001ffffc03ffff8000ffffe000007ffff00ffffe0000',
  'ffffe0000ffffc03ffff80007fffe000007ffff00ffffe0000',
  'ffffe0000ffffc03ffff80007fffe000007ffff007fffe0000',
  'ffffe0000ffffc03ffff80007fffe000007ffff007ffff0000',
  'ffffe0000ffffc03ffff80007fffe00000ffffe007ffff0000',
  'ffffe0000ffffc03ffff80007fffe00000ffffe007ffff0000',
  'ffffe0000ffffc03ffff80007fffe00000ffffe007ffff0000',
  'ffffe0000ffffc03ffff80007fffe00000ffffe003ffff0000',
  'ffffe0000ffffc03ffff80007fffe00000ffffc003ffff0000',
  'ffffe0000ffffc03ffff80007fffe00000ffffc003ffff8000',
  'ffffe0000ffffc03ffff8000ffffe00000ffffc003ffff8000',
  'ffffe0001ffffc03ffff8000ffffe00001ffffc003ffff8000',
  'ffffe0001ffffc03ffff8000ffffe00001ffffc003ffff8000',
  'ffffe0001ffffc03ffff8000ffffe00001ffffc001ffff8000',
  'ffffe0003ffffc03ffff8001ffffe00001ffff8001ffff8000',
  'ffffe0003ffffc03ffff8001ffffe00003ffff8001ffffc000',
  'ffffe0003ffffc03ffff8001ffffc00003ffff8001ffffc000',
  'ffffe0007ffff803ffff8001ffffc00003ffff8001ffffc000',
  'ffffe0007ffff803ffff8003ffffc00003ffff8001ffffc000',
  'ffffe0007ffff803ffff8003ffff800003ffff8001ffffe000',
  'ffffe000fffff003ffff8007ffff800003ffff0000ffffe000',
  'ffffe001fffff003ffff8007ffff800007ffff0000ffffe000',
  'ffffe001fffff003ffff800fffff800007ffff0000ffffe000',
  'ffffe001ffffe003ffff800fffff000007ffff00007fffe000',
  'ffffe003ffffe003ffff801fffff000007ffff00007fffe000',
  'ffffe007ffffe003ffff803ffffe000007fffe00007fffe000',
  'ffffe00fffffc003ffff803ffffe000007fffe00007ffff000',
  'ffffe00fffffc003ffff807ffffc000007fffe00007ffff000',
  'ffffe01fffff8003ffff80fffffc00000ffffe00007ffff000',
  'ffffe03fffff8003ffff80fffffc00000ffffe00007ffff000',
  'ffffe07fffff8003ffff81fffff800000ffffe00003ffff000',
  'ffffe0ffffff0003ffff83fffff800000ffffe00003ffff800',
  'ffffe1ffffff0003ffff87fffff000001ffffc00003ffff800',
  'fffff1fffffe0003ffff8ffffff000001ffffc00003ffff800',
  'fffff1fffffc0003ffffffffffe000001ffffc00003ffff800',
  'fffff00000000003ffffffffffe000001ffffc00003ffff800',
  'fffff00000000003ffffffffffc000001ffff800001ffff800',
  'ffffe00000000003ffffffffff8000001ffff800001ffffc00',
  'ffffe00000000003ffffffffff8000001ffff800001ffffc00',
  'ffffe00000000003ffffffffff8000003ffff800001ffffc00',
  'ffffe00000000003ffffffffff0000003ffff800000ffffc00',
  'ffffe00000000003ffff9fffff0000003ffff800000ffffc00',
  'ffffe00000000003ffff9fffff0000003ffff800000ffffc00',
  'ffffe00000000003ffff8fffff0000003ffff000000ffffe00',
  'ffffe00000000003ffff8fffff0000007ffff000000ffffe00',
  'ffffe00000000003ffff8fffff0000007ffff000000ffffe00',
  'ffffe00000000003ffff87ffff0000007ffff000000ffffe00',
  'ffffe00000000003ffff87ffff8000007ffff0000007ffff00',
  'ffffe00000000003ffff87ffff8000007ffff0000007ffff00',
  'ffffe00000000003ffff87ffff800000ffffe0000007ffff00',
  'ffffe00000000003ffff87ffff800000ffffe0000007ffff00',
  'ffffe00000000003ffff87ffff800000ffffe0000007ffff00',
  'ffffe00000000003ffff83ffff800000ffffe0000003ffff00',
  'ffffe00000000003ffff83ffffc00000ffffc0000003ffff00',
  'ffffe00000000003ffff83ffffc00000ffffc0000003ffff00',
  'ffffe00000000003ffff81ffffc00000ffffc0000003ffff80',
  'ffffe00000000003ffff81ffffe00001ffffc0000003ffff80',
  'ffffe00000000003ffff81ffffe00001ffffc0000003ffff80',
  'ffffe00000000003ffff81ffffe00001ffffc0000001ffff80',
  'ffffe00000000003ffff81ffffe00001ffffc0000001ffffc0',
  'ffffe00000000003ffff81ffffe00003ffff80000001ffffc0',
  'ffffe00000000003ffff80fffff00003ffff80000001ffffc0',
  'ffffe00000000003ffff80fffff00003ffff80000001ffffc0',
  'ffffe00000000003ffff80fffff00003ffff80000001ffffc0',
  'ffffe00000000003ffff80fffff00003ffff80000000ffffe0',
  'ffffe00000000003ffff807ffff00003ffff00000000ffffe0',
  'ffffe00000000003ffff807ffff80003ffff00000000ffffe0',
  'ffffe00000000003ffff807ffff80007ffff00000000ffffe0',
  'ffffe00000000003ffff807ffff80007ffff000000007fffe0',
  'ffffe00000000003ffff803ffff80007ffff000000007fffe0',
  'ffffe00000000003ffff803ffffc0007ffff00000000ffffe0',
  'ffffe00000000003ffff803ffffc0007ffff00000000fffff0',
  'ffffe00000000003ffff803ffffc000fffff3ffffffc7ffff0',
  'ffffe00000000003ffff803ffffc000ffffe3ffffffc7ffff0',
  'ffffe00000000003ffff803ffffc000ffffe3ffffffc7ffff0',
  'ffffe00000000003ffff801ffffe000ffffe0ffffff07ffff8',
  'ffffe00000000003ffff801ffffe000ffffe07ffffe03ffff8',
  'ffffe00000000003ffff801ffffe001ffffc03ffffc03ffff8',
  'ffffe00000000003ffff800fffff001ffffc01ffff803ffff8',
  'ffffe00000000003ffff800fffff001ffffc00ffff003ffff8',
  'ffffe00000000003ffff800fffff001ffffc007ffe001ffff8',
  'ffffe00000000003ffff800fffff001ffff8003ffc001ffff8',
  'ffffe00000000003ffff800fffff001ffff8001ff8001ffffc',
  'ffffe00000000003ffff8007ffff801ffff8000ff0001ffffc',
  'ffffe00000000003ffff8007ffff803ffff80007f0001ffffc',
  'fffff00000000003ffff8007ffff803ffff80007e0001ffffc',
  'ffffe00000000003ffff8007ffff803ffff80003c0000ffffc',
  '7fffc00000000001ffff0003ffff801ffff0000180000ffff8',
  '000000000000000000000000ffff0000000000000000000000',
  '00000000000000000000000000000000000000000000000000',
  '00000000000000000000000000000000000000000000000000',
  '00000000000000000000000000000000000000000000000000',
  'fffffffffffffffffffffffffffffffffffffffffffffffffc',
  'fffffffffffffffffffffffffffffffffffffffffffffffffc',
  'fffffffffffffffffffffffffffffffffffffffffffffffffc',
  'fffffffffffffffffffffffffffffffffffffffffffffffffc',
  'fffffffffffffffffffffffffffffffffffffffffffffffffc',
  'fffffffffffffffffffffffffffffffffffffffffffffffffc',
  'fffffffffffffffffffffffffffffffffffffffffffffffffc',
  'fffffffffffffffffffffffffffffffffffffffffffffffffc',
  'f00f07e1c7f860fe7f807ff00fc01c1f0c03c7fc20fc3803fc',
  'f0c307e1c3fc70fe3f821ff0c7e00c1f0c01c3fc30fc3803fc',
  'f8e38ff1c1fc70fe3fc71ff8e3e3ce3f9e39e1fe71fe3c7bfc',
  'f8f18ff3e0fef1fc3fe79ff8e3f3ff3fbe7fe0fe79fe7c7ffc',
  'f8f18ff3e87cf1fd1fc79ff8f3f3ff1f3e7fe47e79fe3c7ffc',
  'f8f18ff3cc3cf1f99fc71ff8f3f3ff1f7e3fe63e71fe3c7ffc',
  'f8f38ff3ce3cf1f98fc63ff8e3f19f9e7e33e61e71fe3c67fc',
  'f8c78ff3cf1cf1f1cfc03ff847f01f8e7e03e70e71fe3c03fc',
  'f88f8ff3cf8ef1f087c61ff80ff19fcc7e33e78e71fe3c67fc',
  'f8ff8ff3cfc6f1f007c78ff887f3ffc4fe7fe7c671fe3c7ffc',
  'f8ff8ff3cfe0f1f3e7c78ff8e7f3ffe0fe7fe7e279fe7c7ffc',
  'f8ff8ff3efe0f1e7e3c7cff8e3f3ffe1fe7fe7f079fe7c7ffc',
  'f8ffc7e3eff0f1cfe3c78ff8f1f3f7e1fe7ee7f878fe7c7efc',
  'f0ffc3c7c7f8f1c7e1c70ff8f8e087f3fc10e7f87c78fc50fc',
  'f07fe00f83fcf187e0801ff07c4007f3fc00c3fc7e01f801fc',
  'f07ff83f83fff187e0807ff07e400ffffc01c3ffff03f803fc',
  'fffffffffffff3fffffffffffffffffffffffffffffffffffc',
  'ffffffffffffe7fffffffffffffffffffffffffffffffffffc',
  'ffffffffffffe7fffffffffffffffffffffffffffffffffffc',
  'fffffffffffffffffffffffffffffffffffffffffffffffffc',
  'fffffffffffffffffffffffffffffffffffffffffffffffffc',
  'fffffffffffffffffffffffffffffffffffffffffffffffffc',
  'fffffffffffffffffffffffffffffffffffffffffffffffffc',
  'fffffffffffffffffffffffffffffffffffffffffffffffffc',
  'fffffffffffffffffffffffffffffffffffffffffffffffffc',
  'fffffffffffe9f97860f4fdbfc3fd8fff7860cff5ffffffffc',
  'fffffffff9fc1f8600060f83e10fc01f0600041e1ffffffffc',
  'fffffffff8fc3f8600471fc3c7c3c31f8e00421f1ffffffffc',
  'fffffffff07e3fcef9f31fc78fe1e78f8ef9f71f3ffffffffc',
  'fffffffff07e3fcff9ff1fc79ff1e78f8ff9ff8e7ffffffffc',
  'fffffffff67e3fcff9ff1fc71ff1e78f8ff9ff8e7ffffffffc',
  'ffffffffe63e3fcff9ff1fc71ff8e78f8ff9ffc4fffffffffc',
  'ffffffffe63e3fcff9ff00071ff8e39f8ff9ffc1fffffffffc',
  'ffffffffc63e3fcff9ff00071ff8e03f8ff9ffe1fffffffffc',
  'ffffffffc01e3fcff9ff1fc71ff8e23f8ff9fff3fffffffffc',
  'ffffffffcf1e3fcff9ff1fc71ff8e31f8ff9fff3fffffffffc',
  'ffffffff9f8e3fcff9ff1fc79ff9e79f8ff9fff3fffffffffc',
  'ffffffff9fcf3f8ff9ff1fc78ff1e78f8ff9fff3fffffffffc',
  'ffffffff1fc71f9ff8ff1fc7c7e3e3c78ff8ffe1fffffffffc',
  'ffffffff1f83861ff0fe0fc3e3c7c3e307f0ffe1fffffffffc',
  'fffffffe0f83c07fe07e0f83f01fc1f107e07fc0fffffffffc',
  'fffffffffffffffffffffffffffffffffffffffffffffffffc',
  'fffffffffffffffffffffffffffffffffffffffffffffffffc',
  'fffffffffffffffffffffffffffffffffffffffffffffffffc',
  'fffffffffffffffffffffffffffffffffffffffffffffffffc',
  'fffffffffffffffffffffffffffffffffffffffffffffffffc',
  'fffffffffffffffffffffffffffffffffffffffffffffffffc',
  'fffffffffffffffffffffffffffffffffffffffffffffffffc',
  'fffffffffffffffffffffffffffffffffffffffffffffffffc',
];

const SMALL_HEX = [
  'fff0ffff001ffe1fffe000003ffffff8000',
  'fff9ffff801fff1ffff000003ffffff8000',
  'fff8ffffc01fff0ffff800003ffefff8000',
  'fff83fffc01fff07fff800003ffe7ff8000',
  'fff81fffc01fff03fff800007ffe7ffc000',
  'fff81fffe01fff03fffc00007ffc7ffc000',
  'fff80fffe01fff01fffc00007ffc7ffc000',
  'fff807ffe01fff00fffc00007ffc7ffc000',
  'fff807fff01fff00fffe00007ffc7ffe000',
  'fff803fff01fff007ffe0000fffc3ffe000',
  'fff801fff01fff007ffe0000fff83ffe000',
  'fff801fff81fff003ffe0000fff83ffe000',
  'fff801fff81fff003fff0000fff83ffe000',
  'fff800fff81fff003fff0000fff83ffe000',
  'fff800fff81fff001fff0000fff83ffe000',
  'fff800fff81fff001fff0001fff81fff000',
  'fff8007ff81fff001fff0001fff01fff000',
  'fff8007ffc1fff001fff0001fff01fff000',
  'fff8007ffc1fff001fff0001fff01fff000',
  'fff8007ffc1fff001fff0001fff01fff000',
  'fff8007ffc1fff001fff0001fff00fff800',
  'fff800fff81fff001fff0003ffe00fff800',
  'fff800fff81fff001fff0003ffe00fff800',
  'fff800fff81fff003fff0003ffe00fff800',
  'fff800fff81fff003fff0003ffe00fff800',
  'fff801fff81fff003fff0003ffe00fffc00',
  'fff801fff81fff003ffe0007ffe00fffc00',
  'fff801fff81fff007ffe0007ffe007ffc00',
  'fff803fff01fff007ffe0007ffc007ffc00',
  'fff807fff01fff00fffc0007ffc007ffc00',
  'fff807fff01fff00fffc0007ffc007ffc00',
  'fff80fffe01fff01fffc0007ffc003ffe00',
  'fff80fffe01fff01fff8000fff8003ffe00',
  'fff81fffc01fff03fff8000fff8003ffe00',
  'fff83fffc01fff07fff8000fff8003ffe00',
  'fff87fffc01fff0ffff0000fff8003ffe00',
  'fff8ffff801fff1fffe0000fff8003fff00',
  'fff8ffff001fff1fffe0001fff8003fff00',
  'fff9fffe001fffffffe0001fff8001fff00',
  'fff80000001fffffffc0001fff0001fff00',
  'fff80000001fffffff80001fff0001fff00',
  'fff80000001fffffff80001fff0001fff00',
  'fff80000001fffffff80001fff0000fff00',
  'fff80000001fff3fff00003fff0000fff80',
  'fff80000001fff3fff00003ffe0000fff80',
  'fff80000001fff3fff00003ffe0000fff80',
  'fff80000001fff1fff80003ffe0000fff80',
  'fff80000001fff1fff80003ffe0000fffc0',
  'fff80000001fff1fff80007ffe0000fffc0',
  'fff80000001fff1fff80007ffc00007ffc0',
  'fff80000001fff1fff80007ffc00007ffc0',
  'fff80000001fff0fff80007ffc00007ffc0',
  'fff80000001fff0fffc0007ffc00007ffc0',
  'fff80000001fff0fffc0007ffc00007ffc0',
  'fff80000001fff0fffc000fffc00003ffe0',
  'fff80000001fff07ffe000fff800003ffe0',
  'fff80000001fff07ffe000fff800003ffe0',
  'fff80000001fff07ffe000fff800003ffe0',
  'fff80000001fff07ffe000fff800003fff0',
  'fff80000001fff07ffe000fff800003fff0',
  'fff80000001fff03ffe001fff000001fff0',
  'fff80000001fff03fff001fff000001fff0',
  'fff80000001fff03fff001fff000001fff0',
  'fff80000001fff03fff001fff000001fff0',
  'fff80000001fff01fff801fff380039fff8',
  'fff80000001fff01fff803fff3ffffdfff8',
  'fff80000001fff01fff803fff3ffff8fff8',
  'fff80000001fff01fff803ffe0fffe0fff8',
  'fff80000001fff00fff803ffe07ffc0fff8',
  'fff80000001fff00fffc03ffe03ff80fff8',
  'fff80000001fff00fffc03ffe01ff007ffc',
  'fff80000001fff00fffc07ffc00fe007ffc',
  'fff80000001fff00fffc07ffc007c007ffc',
  'fff80000001fff00fffe07ffc007c007ffc',
  'fff80000001fff007ffe07ffc0038007ffc',
  '00000000000000003ffc000000000000000',
  '00000000000000000000000000000000000',
  '00000000000000000000000000000000000',
  'ffffffffffffffffffffffffffffffffffc',
  'ffffffffffffffffffffffffffffffffffc',
  'ffffffffffffffffffffffffffffffffffc',
  'ffffffffffffffffffffffffffffffffffc',
  'ffffffffffffffffffffffffffffffffffc',
  'fffffffffffffffffffdffffffffffffdfc',
  'e063e23f31f3e07f11c043881c7c478c07c',
  'e733e71f31f3f33f99e7e7dcfc3ee7ce77c',
  'e733f70f3be3f33f99e7f39cfc3eefce7fc',
  'e733f76731e9f33f99e7f3bcfc9eefce7fc',
  'e733f77331cdf07f99e0f3bc1cceefce0fc',
  'e273f77131c8f23f83e4f93c1ce6efce4fc',
  'e7f3f77931c0f31f93e7f97cfcf2efce7fc',
  'e7f3e77c319ef39f99e7fc7cfcf0e7ce7fc',
  'e7f1e77e31be739f9ce7bcfcecf8e7de7bc',
  'e3f8cf3f313e233f1c407cf80cfcf11c03c',
  'e3fe3e3ff31e20ff0f407ff80cfff87c07c',
  'fffffffff3ffffffffffffffffffffffffc',
  'fffffffff7ffffffffffffffffffffffffc',
  'ffffffffffffffffffffffffffffffffffc',
  'ffffffffffffffffffffffffffffffffffc',
  'ffffffffffffffffffffffffffffffffffc',
  'ffffffffffffffffffffffffffffffffffc',
  'ffffffffdf58873cfe3f4ff621bebfffffc',
  'ffffffcf1f10023c798e0384000e3fffffc',
  'ffffff8f9f373b3e73e733cdcece7fffffc',
  'ffffff879fbf3f3e67e339cfcfe6ffffffc',
  'ffffffa79fbf3f3e67f33bcfcfe4ffffffc',
  'ffffff279fbf3f0067f333cfcff1ffffffc',
  'ffffff039fbf3f3e67f307cfcff1ffffffc',
  'ffffff539fbf3f3e67f323cfcffbffffffc',
  'fffffef99f3f3f3e67f333cfcffbffffffc',
  'fffffef98f7f3f3e73e739cfcff3ffffffc',
  'fffffc78c07e1e3c78ce1c8787f1ffffffc',
  'fffffd7ff1feffbffe3ffefffff5ffffffc',
  'ffffffffffffffffffffffffffffffffffc',
  'ffffffffffffffffffffffffffffffffffc',
  'ffffffffffffffffffffffffffffffffffc',
  'ffffffffffffffffffffffffffffffffffc',
  'ffffffffffffffffffffffffffffffffffc',
];

/** The logo for 80 mm paper. */
export const PRA_LOGO: PraLogo = { width: 198, height: 170, rows: unpack(LARGE_HEX, 198) };

/** The logo for 58 mm paper. */
export const PRA_LOGO_SMALL: PraLogo = { width: 138, height: 118, rows: unpack(SMALL_HEX, 138) };

/**
 * The larger logo as a PNG, for the places that take a picture and not dots.
 * 200 across: padded to whole bytes, which a raster printer wants.
 */
export const PRA_LOGO_PNG_BASE64 = [
  'iVBORw0KGgoAAAANSUhEUgAAAMgAAACqAQAAAADAHz1iAAAD+klEQVR42tXWv47bNhwH8B/Bgxigqgm0iwMwVh9BQwcOhtVH6Njx',
  'HkHZLoBR82AgWg7OCwR5ho4dDgivN9xSoGOXoKERIB3LTlUAVezxj2RJln29Qwo0HAwbH0vinx+/FCjIBCBjBFQA1BhTA1KQGAMS',
  'KACsagAOgI0xFYD7CwggO0GNEC8CIKsB5l7KnVDpJWtFNqJaAS+qEQ2QWBF7UgaRAKsg2IsdiBXlRNvxDETvSb2TrC8mSDkmxErV',
  'iLYDcyL6gncivdROVF9wkGQgyotppPxXgoJQK2QnOog4LtIK3CllEHmnVMdkNSJ+wT6i1IckOSpZX8Se9GYHHiamld7K+S8j0i77',
  'QJKByE6FjEp9TDLTPnCvrt2ciUa6e6Eak3JMmp218iKD1N192pPO3naxY1pp8qArZJAUaCA6jNIlYNkVdVB2KYaDqCDCZ+KiK9hJ',
  'SMu5i0K3r4PYHDU+R/cFWfGR2xPjUvq4JC52/Ieb61ayVtB9RI3LKkjZl/QBwoMQP3l7Iu8l82OSBbGldQ9xvz+CLHZS70niwuUe',
  'kvUk60sIlweJOSbJUPyJNhRblP+J2F3VEellNSb4iFR3ieyLOiLowN16QoZy++ZyCoDkqKj7yG1aWikBiAQ8IjY81b74oygZiE1l',
  't9/doMdEwOqASHvTEcFGoUOise1IVyrXP2xKMiZuJRohe0IPXVMnNnhAujq2Fbby80CMyUwJGEynCbdqofWk1x4kAsYb+kSlKJeU',
  '4V+EzCQpkz/1s5qhP87f1QiKV0s6QzdCLTR5ST/oZ2aGfney3nCSWGE53kymKn1H4Qa2PyFYFzyiokAqTvEmgtOvJBXXcCW9fHZV',
  'oJyl+HkE+an8XF7DNsjjbYFTljv5RsXqxstzHk23BeZM4Q1JU/k+1jew/RnB+iWPpk8LMk0UfkM0l3V8dgNb27cfeTTlBblkGpck',
  'fSzfxzxcI3g0ZQWpGMeXETwRMmbhOVZoEcWM44sIqJDxJPRa8OgRLeIJm9rxUJAxaYRNHpFiOmEcF9HJrVzga3Elz6EQM8ZwwSg7',
  'w+sXlxH66wJfXZ//eg6FpOUCFXP6WpOrt1WEzCskDTYIConVAsicvpZEvrVH7Azge1w3KxcdXNP4AfJ/rtEfvp6X332B1JfiZP5B',
  'fNsKRnpuqnJBzxK9NH9rvZNzNTdv8hmbzXJuftN5K0Sq6TrKGacx5+uT/LQnGHKWklvBwGUrJ0HyPYlVEHxh5YkYyKrK8Sbl+Pbw',
  'a4W18kJx7F4pgyS6udvGSrSTad5K3peUh17jOB3I9JRb4b7XHclZnmKRMzaxlSo6PcgXc01EOZuw2WRJulIuEklluSA6IUsqE/EJ',
  '59tB+QcFHQeOWjBULgAAAABJRU5ErkJggg==',
].join('');

/** Clear paper kept at each side of the mark, in dots. */
const SIDE_MARGIN = 16;

export interface PraMark {
  /** The whole mark as rows of '0' and '1', `paperDots` across. */
  rows: string[];
  /** Logo to the left of the QR code; false only when the paper is too narrow and it sits above. */
  sideBySide: boolean;
  /** Where the logo went, and which size of it. */
  logo: { x: number; y: number } & PraLogo;
  qr: { x: number; y: number; size: number };
}

/**
 * The PRA logo and the QR code as one picture, at the printer's own dots.
 *
 * Side by side, logo on the left and centred against the code. The logo is
 * the larger size where that is no taller than the code and the pair fits
 * across the paper (80 mm), and the smaller one otherwise (58 mm). Only where
 * even the smaller one cannot sit beside the code does it go above it.
 * Between the two is the code's quiet zone: four modules of clear paper,
 * which a phone needs to find the code.
 */
export function composePraMark(qrRows: string[], paperDots: number, scale: number): PraMark {
  const size = qrRows.length * scale;
  const quiet = scale * 4;
  const fitsBeside = (art: PraLogo) => art.width + quiet + size <= paperDots - SIDE_MARGIN * 2;
  const art = PRA_LOGO.height <= size && fitsBeside(PRA_LOGO) ? PRA_LOGO : PRA_LOGO_SMALL;
  const sideBySide = fitsBeside(art);

  const height = sideBySide ? Math.max(size, art.height) : art.height + quiet + size;
  const left = Math.floor((paperDots - (art.width + quiet + size)) / 2);
  const logo = sideBySide
    ? { x: left, y: Math.floor((height - art.height) / 2) }
    : { x: Math.floor((paperDots - art.width) / 2), y: 0 };
  const qr = sideBySide
    ? { x: left + art.width + quiet, y: Math.floor((height - size) / 2), size }
    : { x: Math.floor((paperDots - size) / 2), y: art.height + quiet, size };

  const blank = '0'.repeat(paperDots);
  const put = (row: string, x: number, dots: string) => row.slice(0, x) + dots + row.slice(x + dots.length);
  const rows: string[] = [];
  for (let y = 0; y < height; y += 1) {
    let row = blank;
    const logoRow = art.rows[y - logo.y];
    if (logoRow) row = put(row, logo.x, logoRow);
    const qrRow = y >= qr.y ? qrRows[Math.floor((y - qr.y) / scale)] : undefined;
    if (qrRow) {
      let dots = '';
      for (let c = 0; c < qrRow.length; c += 1) dots += (qrRow[c] === '1' ? '1' : '0').repeat(scale);
      row = put(row, qr.x, dots);
    }
    rows.push(row);
  }
  return { rows, sideBySide, logo: { ...logo, ...art }, qr };
}
