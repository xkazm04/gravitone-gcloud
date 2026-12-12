// THE BLACK SCAN OF AN ASSEMBLED CUT: ffmpeg blackdetect with its parameters spelled out, and a sentence that names them.
//
// Named without parameters, blackdetect inherits a 2 s minimum, longer than any black insert it is meant to catch
// (registry: silent-defects-get-a-code-or-an-error, 2026-12-12). Measured on the Front Row Job film (46.3 s, 832x448,
// rebuilt as its mix builds the picture, black planted before the grade with temporal noise): the defaults reported
// 0 of 2 planted black inserts (1.0 s, 0.5 s); d=0.1:pix_th=0.10 reported 2 of 2 and a 3-frame (0.125 s) insert that
// d=0.2 misses; the approved film, unplanted, reported nothing at any setting.
//
// The scan reports; it never refuses. A report with no video stream in it is `unmeasured`, never `none`.

/** A black stretch this long or longer is reported: under three frames at 24 fps, so a 3-frame hole is seen. */
export const BLACK_MIN_S = 0.1;
/** A pixel at or under this luma share counts as black (blackdetect's own default, spelled out so it cannot drift). */
export const BLACK_PIX_TH = 0.1;

/** The filter as run, so every report carries the parameters it was measured with. */
export const BLACK_FILTER = `blackdetect=d=${BLACK_MIN_S}:pix_th=${BLACK_PIX_TH.toFixed(2)}`;

/** The ffmpeg argv that decodes `file`'s picture through the black scan into nothing; findings land on stderr. No shell. Pure. */
export const blackScanArgs = (file: string): readonly string[] => ["-hide_banner", "-nostdin", "-nostats", "-i", file, "-an", "-vf", BLACK_FILTER, "-f", "null", "-"];

export interface BlackStretch {
  readonly startS: number;
  readonly seconds: number;
}

/** blackdetect's lines (`black_start:10 black_end:11 black_duration:1`), or undefined when the report shows no video
 *  stream was read (nothing was measured). Pure. */
export function blackStretches(stderr: string): readonly BlackStretch[] | undefined {
  if (!/Stream #\d+:\d+.*Video/.test(stderr)) return undefined;
  return [...stderr.matchAll(/black_start:\s*([\d.]+)\s+black_end:\s*([\d.]+)\s+black_duration:\s*([\d.]+)/g)].map((m) => ({ startS: Number(m[1]), seconds: Number(m[3]) }));
}

const s = (x: number): string => `${x.toFixed(2)} s`;

/** The scan's sentence for a cut's note: its parameters first, then each stretch, `none`, or `unmeasured` with why. Pure. */
export function blackScanNote(stderr: string | undefined, why?: string): string {
  const head = `black scan (${BLACK_FILTER})`;
  const got = stderr === undefined ? undefined : blackStretches(stderr);
  if (got === undefined) return `${head}: unmeasured${why === undefined ? "" : `: ${why}`}`;
  if (got.length === 0) return `${head}: none`;
  return `${head}: ${got.map((b) => `black ${s(b.seconds)} from ${s(b.startS)}`).join(", ")}`;
}
