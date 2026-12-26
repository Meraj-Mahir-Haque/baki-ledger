import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";

const DraftEntrySchema = z.object({
  entries: z
    .array(
      z.object({
        customer_name: z.string().trim().min(1),
        items_summary: z.string().trim().min(1),
        total_amount: z.number().nonnegative(),
        paid_amount: z.number().nonnegative(),
        due_amount: z.number().nonnegative(),
        confidence: z.enum(["high", "medium", "low"]),
      })
    )
    .min(1),
});

const draftJsonSchema = {
  type: "object",
  properties: {
    entries: {
      type: "array",
      items: {
        type: "object",
        properties: {
          customer_name: { type: "string" },
          items_summary: { type: "string" },
          total_amount: { type: "number" },
          paid_amount: { type: "number" },
          due_amount: { type: "number" },
          confidence: { type: "string", enum: ["high", "medium", "low"] },
        },
        required: [
          "customer_name",
          "items_summary",
          "total_amount",
          "paid_amount",
          "due_amount",
          "confidence",
        ],
      },
    },
  },
  required: ["entries"],
};

export async function POST(req: Request) {
  let body: { textNote?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const textNote = body.textNote?.trim();
  if (!textNote) {
    return NextResponse.json(
      { error: "Please enter a shop note to parse." },
      { status: 400 }
    );
  }

  if (!process.env.GEMINI_API_KEY) {
    return NextResponse.json(
      {
        error:
          "GEMINI_API_KEY is not set in frontend/.env.local. Use 'Demo Parse' to test without a key.",
      },
      { status: 503 }
    );
  }

  try {
    const ai = new GoogleGenAI({});
    const interaction = await ai.interactions.create({
      model: process.env.GEMINI_MODEL ?? "gemini-4-hydrogen",
      system_instruction:
        "Extract small retail shop ledger entries from Bangla, Banglish, or English notes. Do not invent missing prices or names; if any field is ambiguous, mark confidence as 'low'. Keep due_amount equal to max(0, total_amount - paid_amount).",
      input: textNote,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: draftJsonSchema,
      },
    });

    const rawText = interaction.output_text ?? "";
    const parsedJson = JSON.parse(rawText);
    const validated = DraftEntrySchema.safeParse(parsedJson);

    if (!validated.success) {
      return NextResponse.json(
        {
          error: "Model output failed schema validation.",
          issues: validated.error.flatten(),
        },
        { status: 422 }
      );
    }

    // Always return draft rows for human review — never write straight to storage
    return NextResponse.json(validated.data);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unexpected Gemini API error.";
    const status = message.includes("429") ? 429 : 502;
    return NextResponse.json({ error: message }, { status });
  }
}