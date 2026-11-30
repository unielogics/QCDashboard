import { CellChip } from "@/components/ds";
import { lacksHouseNumber } from "@/lib/typedAddress";

/**
 * The property address on a file's Contact card.
 *
 * An address that is on file with no house number is marked, so the gap is
 * seen on the file itself and corrected with the pencil. Address lookups used
 * to drop the number a client typed when they knew the street and not the
 * building; files saved then still carry the street alone.
 */
export function PropertyAddressLine({ address }: { address: string | null | undefined }) {
  const line = (address ?? "").trim();
  return (
    <div className="kv">
      <span className="sub">Property address</span>
      <b style={{ overflowWrap: "anywhere" }}>
        {line || "Not provided"}
        {lacksHouseNumber(line) ? (
          <>
            {" "}
            <CellChip tone="warn" title="This address has no house number. Add it with the pencil if the property has one.">
              No house number
            </CellChip>
          </>
        ) : null}
      </b>
    </div>
  );
}
