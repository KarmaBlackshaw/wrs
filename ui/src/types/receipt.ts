export type TReceiptPhoto = {
  dataUrl: string;
  width: number;
  height: number;
  format: "JPEG" | "PNG";
};

export type TReceiptAssign = "personal" | "business";
