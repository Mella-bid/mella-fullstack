/**
 * Name of the non-secret "probably signed in" marker cookie the API sets next to the real (HttpOnly) session
 * cookies. It only lets the server skip work for visitors who never signed in; it grants nothing.
 */
export const SESSION_MARKER_COOKIE = 'mella_auth';
