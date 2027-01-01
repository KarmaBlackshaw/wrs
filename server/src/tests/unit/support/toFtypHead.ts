const BRAND_BYTES = 4;
const FTYP_BASE_BYTES = 16;

export const toFtypHead = ({ major, compatible = [], boxSize, tail }: { major: string; compatible?: string[]; boxSize?: number; tail?: Uint8Array }) => {
  const encoder = new TextEncoder();
  const body = encoder.encode(`ftyp${major}\0\0\0\0${compatible.join("")}`);
  const head = new Uint8Array(BRAND_BYTES + body.length + (tail?.length ?? 0));

  new DataView(head.buffer).setUint32(0, boxSize ?? FTYP_BASE_BYTES + BRAND_BYTES * compatible.length);
  head.set(body, BRAND_BYTES);

  if (tail) {
    head.set(tail, BRAND_BYTES + body.length);
  }

  return head;
};
