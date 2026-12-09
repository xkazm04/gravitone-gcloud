// The size-bound copy of a finished music video: the picture re-encoded to a target file size, the
// sound stream copied as it is (`pipeline/mv-compact.mts` runs it). Pure: the arithmetic and the
// ffmpeg arguments, nothing spawned here.
//
// Why two passes at a bitrate instead of a higher crf: a crf holds the quantiser, so the file grows with
// the track's length and with how much moves; the owner's bound is a SIZE ("50-60MB", 2026-11-26, on
// the paste-pulse album whose videos came out at 72-137 MB). A bitrate computed from the length lands
// every track in the band, and the second pass spends it where the picture moves.
//
// Why libx264 veryslow and not HEVC/AV1 (measured 2026-11-26 on 40 s of "Keep the Window Cracked",
// paste-pulse, the album's heaviest video at 3.8 Mb/s; VMAF against that video):
//   libx264 veryslow, tune animation, crf 31, keyint 300   1.55 Mb/s   91.1
//   libx264 veryslow, tune animation, crf 29, keyint 300   1.99 Mb/s   93.5
//   libx264 slow,     crf 30                               2.17 Mb/s   91.5
//   libx265 veryslow, crf 30, keyint 300 (10x the time)    2.42 Mb/s   93.4
//   libx265 slow,     crf 28                               3.11 Mb/s   94.6
//   av1_nvenc p7,     cq 44                                2.35 Mb/s   87.4
// A held picture with marks that swell in place is the case many reference frames and long B-runs are
// for; the newer codecs spent their bits re-drawing the source's own compression. The measurement is of
// a printed look - a filmed or hazy picture is another one, so `tune` is an argument.

/** The default target, in MiB - what a file manager shows as "MB". 55 MiB is 57.7 decimal MB: inside 50-60 either way. */
export const COMPACT_DEFAULT_MB = 55;

/** Container and rate-control slack kept back from the target, as a share of the file. */
export const COMPACT_OVERHEAD = 0.015;

/** The video bitrate (kb/s) that lands `durationS` of picture at `targetMb` MiB beside an audio stream
 *  of `audioBps` copied as it is. Never below 1: a caller checks `compactIsWorthIt` first. */
export function compactVideoKbps(targetMb: number, durationS: number, audioBps: number, overhead = COMPACT_OVERHEAD): number {
  if (!(targetMb > 0) || !(durationS > 0) || !(audioBps >= 0)) throw new Error("compactVideoKbps: a target, a duration and an audio bitrate are needed");
  const fileBps = (targetMb * 1048576 * 8) / durationS;
  return Math.max(1, Math.floor((fileBps * (1 - overhead) - audioBps) / 1000));
}

/** A source already inside the target is left alone: re-encoding it would only cost a generation. */
export function compactIsWorthIt(sourceBytes: number, targetMb: number): boolean {
  return sourceBytes > targetMb * 1048576;
}

export type CompactPass = { src: string; out: string; passlog: string; videoKbps: number; tune?: string };

const video = (p: CompactPass): string[] => [
  "-c:v", "libx264", "-preset", "veryslow", ...(p.tune ? ["-tune", p.tune] : []),
  "-b:v", `${p.videoKbps}k`, "-g", "300", "-pix_fmt", "yuv420p", "-passlogfile", p.passlog,
];

/** Pass one: the analysis, no file written. */
export const compactPassOne = (p: CompactPass): string[] =>
  ["-y", "-v", "error", "-i", p.src, "-map", "0:v:0", ...video(p), "-pass", "1", "-an", "-f", "null", "-"];

/** Pass two: the picture at its bitrate, the first audio stream copied packet for packet. */
export const compactPassTwo = (p: CompactPass): string[] =>
  ["-y", "-v", "error", "-i", p.src, "-map", "0:v:0", "-map", "0:a:0?", ...video(p), "-pass", "2", "-c:a", "copy", "-movflags", "+faststart", "-f", "mp4", p.out];
