import { AppError } from "@gt/domain/errors";
import type { ModelOption } from "@gt/domain/produce";

import { PROVIDER_IDS, type ProviderId } from "@/lib/imaging/types";

// THE VENDOR A PART'S RECEIPT PRICED IS THE VENDOR CALLED (vendor-routing-and-calibration,
// generative-provider-routing). A part's option names a kernel provider (`codex`, `google`,
// `leonardo`, `agy`, `leonardo-studio`); the imaging router names vendors by its own ids. The
// two rosters are spelled alike today, but "alike" is not a mapping: this is the one place the
// kernel's word becomes the router's, and an option the router does not know is a refusal in the
// work's own sentence - never a quiet fall back to the dev plan order, which would serve and
// bill a vendor the receipt never quoted.
//
// The call is PINNED, not preferred. `prefer` reorders and drops itself when the vendor has no
// key; a refusal walks the chain to the next vendor. The receipt held ONE vendor's price, and
// a Runs re-route that stays on the lane moves exactly this option - so the job's call follows it
// and a vendor that fails fails as itself.

const KNOWN: ReadonlySet<string> = new Set(PROVIDER_IDS);
const isImagingVendor = (id: string): id is ProviderId => KNOWN.has(id);

/** The imaging vendor an image option routes to, or the refusal that says which option it could not map. */
export function imagingVendorOf(option: Pick<ModelOption, "key" | "provider">): ProviderId {
  if (isImagingVendor(option.provider)) return option.provider;
  throw new AppError("invalid", `${option.key} names ${option.provider}, which the imaging router does not know; known vendors: ${PROVIDER_IDS.join(", ")}`);
}
