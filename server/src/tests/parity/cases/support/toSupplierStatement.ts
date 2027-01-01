import { SETUP_TIME } from "./setupTime.ts";
import { toSupplierId } from "./toSupplierId.ts";

type TSupplierSetup = {
  n: number;
  name?: string;
  contactName?: string;
  phone?: string;
  email?: string;
  terms?: string;
  isActive?: boolean;
  createdAt?: string;
};

const toSqlText = (value?: string) => (value === undefined ? "null" : `'${value.replaceAll("'", "''")}'`);

export const toSupplierStatement = ({ n, name = `Supplier ${n}`, contactName, phone, email, terms, isActive = true, createdAt = SETUP_TIME }: TSupplierSetup) =>
  `insert into public.suppliers (id, created_at, updated_at, name, contact_name, phone, email, terms, active)
    values ('${toSupplierId(n)}', '${createdAt}', '${createdAt}', ${toSqlText(name)}, ${toSqlText(contactName)}, ${toSqlText(phone)},
      ${toSqlText(email)}, ${toSqlText(terms)}, ${isActive})`;
