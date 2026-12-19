// The rules for announcement input: a title and a Markdown body, trimmed and checked against the
// same limits as the database. Each problem is reported against its field (`title`, `body`,
// `pinned`), so the compose form can show it under that field. The web form mirrors these limits.
import { z } from 'zod';
import { MAX_ANNOUNCEMENT_BODY_LENGTH, MAX_ANNOUNCEMENT_TITLE_LENGTH } from '../db/schema';

export const TITLE_REQUIRED = 'Add a title.';
export const TITLE_TOO_LONG = `Keep the title to ${MAX_ANNOUNCEMENT_TITLE_LENGTH} characters or fewer.`;
export const BODY_REQUIRED = 'Write something.';
export const BODY_TOO_LONG = `Keep the post to ${MAX_ANNOUNCEMENT_BODY_LENGTH.toLocaleString('en-US')} characters or fewer.`;
export const DRAFT_CANT_BE_PINNED = "Drafts can't be pinned. Publish it to pin it.";

/**
 * A text field: trimmed at the ends, then 1 to `max` characters. Characters are counted as the
 * database's `char_length` counts them (code points), so "😀" is one.
 */
function text(required: string, tooLong: string, max: number) {
  return z.string().transform((value, ctx) => {
    const trimmed = value.trim();
    const problem = trimmed === '' ? required : Array.from(trimmed).length > max ? tooLong : null;
    if (problem) {
      ctx.addIssue({ code: 'custom', message: problem });
      return z.NEVER;
    }
    return trimmed;
  });
}

/** `AnnouncementInput`: the title and the body, as they'll be saved. */
export const announcementInputSchema = z.object({
  title: text(TITLE_REQUIRED, TITLE_TOO_LONG, MAX_ANNOUNCEMENT_TITLE_LENGTH),
  body: text(BODY_REQUIRED, BODY_TOO_LONG, MAX_ANNOUNCEMENT_BODY_LENGTH),
});

export type AnnouncementInput = z.output<typeof announcementInputSchema>;

/**
 * `createAnnouncement`'s input and options, flattened (`{ ...input, publish, pinned }`) so every
 * problem is reported at once against `title`, `body` or `pinned`.
 */
export const createAnnouncementSchema = announcementInputSchema
  .extend({
    publish: z.boolean(),
    pinned: z
      .boolean()
      .nullish()
      .transform((value) => value ?? false),
  })
  .refine((value) => !(value.pinned && !value.publish), {
    path: ['pinned'],
    message: DRAFT_CANT_BE_PINNED,
    // Checked even when the title or body has a problem, so the form shows them all at once.
    // GraphQL has already checked that publish and pinned are booleans.
    when: () => true,
  });

export type CreateAnnouncement = z.output<typeof createAnnouncementSchema>;
