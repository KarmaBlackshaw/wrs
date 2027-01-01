import { DomainError } from "../../lib/errors/domainError.ts";

const NAME_MAX = 255;

export const toVariationName = ({ productName, label, field }: { productName: string; label: string; field: "label" | "variationLabel" }) => {
  const name = `${productName} - ${label}`;

  if ([...name].length > NAME_MAX) {
    throw new DomainError({
      statusCode: 400,
      code: "validation",
      message: "The product name and variation label are too long together.",
      details: { field },
    });
  }

  return name;
};
