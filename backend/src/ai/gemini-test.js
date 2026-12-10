import { GoogleGenAI } from "@google/genai";

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

if (!GEMINI_API_KEY) {
    throw new Error("Missing GEMINI_API_KEY");
}

const ai = new GoogleGenAI({
    apiKey: GEMINI_API_KEY,
});

export async function generateContent(context) {
    const response = await ai.models.generateContent({
        model: "gemini-3.5-flash-lite",
        contents: context,
    });

    return response.text;
}