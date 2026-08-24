import { z } from "zod";

const segmentSchema = z
  .string()
  .min(1)
  .max(256)
  .refine((value) =>
    [...value].every((character) => {
      const codePoint = character.codePointAt(0);
      return codePoint !== undefined && codePoint > 31 && codePoint !== 127;
    }),
  )
  .refine((value) => value !== "." && value !== "..")
  .refine((value) => !value.includes("/") && !value.includes("\\"));

const objectKeyInputSchema = z.object({
  organizationId: segmentSchema,
  projectId: segmentSchema,
  objectId: segmentSchema,
});

export type ProjectObjectKeyInput = z.infer<typeof objectKeyInputSchema>;

export const buildProjectObjectKey = (input: ProjectObjectKeyInput): string => {
  const parsed = objectKeyInputSchema.parse(input);
  return `${parsed.organizationId}/${parsed.projectId}/${parsed.objectId}`;
};

export const assertProjectObjectKey = (
  key: string,
  input: ProjectObjectKeyInput,
): void => {
  if (buildProjectObjectKey(input) !== key)
    throw new Error("object key is outside project scope");
};
