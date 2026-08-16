import { z } from "zod";
import { EventIdSchema } from "./ids";
import { JsonValueSchema } from "./json";

export const EVENT_CURSOR_MAX = "18446744073709551615";
export const EVENT_CURSOR_MAX_EXTENSION = "x-canvas-max-uint64-decimal";
export const EVENT_PAGE_DEFAULT_LIMIT = 50;
export const EVENT_PAGE_MAX_LIMIT = 100;

export const EventCursorSchema = z
  .string()
  .regex(/^(?:0|[1-9][0-9]{0,19})$/)
  .refine(
    (value) =>
      value.length < EVENT_CURSOR_MAX.length || value <= EVENT_CURSOR_MAX,
  )
  .brand("EventCursor")
  .meta({
    title: "EventCursor",
    [EVENT_CURSOR_MAX_EXTENSION]: EVENT_CURSOR_MAX,
  });
export type EventCursor = z.infer<typeof EventCursorSchema>;

export const PageRequestSchema = z
  .object({
    cursor: EventCursorSchema.optional(),
    limit: z
      .number()
      .int()
      .min(1)
      .max(EVENT_PAGE_MAX_LIMIT)
      .default(EVENT_PAGE_DEFAULT_LIMIT),
  })
  .strict();
export type PageRequest = z.infer<typeof PageRequestSchema>;

export const createPageSchema = <ItemSchema extends z.ZodType>(
  itemSchema: ItemSchema,
) =>
  z
    .object({
      items: z.array(itemSchema).max(EVENT_PAGE_MAX_LIMIT),
      nextCursor: EventCursorSchema.nullable(),
    })
    .strict();

export const EventTypeSchema = z
  .string()
  .min(3)
  .max(128)
  .regex(/^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*){2,}$/)
  .brand("EventType");
export type EventType = z.infer<typeof EventTypeSchema>;

export const EventSchema = z
  .object({
    id: EventIdSchema,
    cursor: EventCursorSchema,
    type: EventTypeSchema,
    occurredAt: z.string().datetime({ offset: true }),
    payload: JsonValueSchema,
  })
  .strict();
export type Event = z.infer<typeof EventSchema>;

export const EventPageSchema = createPageSchema(EventSchema).meta({
  title: "EventPage",
});
export type EventPage = z.infer<typeof EventPageSchema>;
