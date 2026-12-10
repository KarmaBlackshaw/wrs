import { AUTH_EMAIL_DOMAIN } from "@/constants/auth";

export function usernameEmail(username: string) {
  return `${username.trim().toLowerCase()}@${AUTH_EMAIL_DOMAIN}`;
}
