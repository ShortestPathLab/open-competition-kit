/**
 * Who an entry belongs to.
 *
 * Today that is the user who submitted it, and this function is one line. It is
 * a function anyway, and everything in this package asks it instead of reading
 * `submission.user`, because the day competitions are entered by teams the
 * answer becomes the team, and that should be a change to this file and to no
 * other. Pool rules, "may two entries by one competitor meet", ratings per
 * competitor and the ladder's one row each all mean the entrant.
 */
export const entrantOf = (submission: { user: string }): string => submission.user;
