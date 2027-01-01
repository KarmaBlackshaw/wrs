const COOKIE_MAX_AGE_SECONDS = 400 * 24 * 60 * 60;

export const SESSION_COOKIE = "__Host-wrs_session";

export const SESSION_COOKIE_OPTIONS = { httpOnly: true, secure: true, sameSite: "strict", path: "/", maxAge: COOKIE_MAX_AGE_SECONDS } as const;

export const LOGIN_BODY_LIMIT = 4 * 1024;

export const PASSWORD_COST = 12;

export const PASSWORD_QUEUE_LIMIT = 20;

export const DEVICE_LOGINS_AT_ONCE = 3;

export const DEVICE_ATTEMPTS = 30;

export const NAME_ATTEMPTS = 10;

export const ATTEMPT_WINDOW_SECONDS = 15 * 60;
