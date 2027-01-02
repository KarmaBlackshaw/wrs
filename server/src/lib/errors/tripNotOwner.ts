import { DomainError } from "./domainError.ts";

export const tripNotOwner = () => new DomainError({ statusCode: 403, code: "trip.not_owner", message: "This trip belongs to another rider." });
