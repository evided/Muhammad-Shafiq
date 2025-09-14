/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
import { GoogleGenAI, Modality } from "@google/genai";
import type { GenerateContentResponse } from "@google/genai";

const API_KEY = process.env.API_KEY;

if (!API_KEY) {
  throw new Error("API_KEY environment variable is not set");
}

const ai = new GoogleGenAI({ apiKey: API_KEY });


// --- Creative Directives for Varied Imagery ---
export const POSES = [
    "standing gracefully, with a serene expression.",
    "sitting thoughtfully on traditional furniture or steps.",
    "captured in a candid walking motion through a scenic street.",
    "leaning gently against a historic wall or pillar.",
    "in a subtle, traditional dance pose.",
    "looking over their shoulder towards the camera with a soft smile.",
    "interacting with a cultural object (e.g., holding a fan, a flower, or a craft).",
    "a profile shot, looking out at the landscape."
];

export const CAMERA_SHOTS = [
    "a stunning full-body portrait that showcases the entire outfit.",
    "an elegant medium shot from the waist up.",
    "a dramatic and detailed close-up shot focusing on the person and the attire's textures.",
    "a beautiful environmental portrait where the background is as important as the subject.",
    "a dynamic low-angle shot to create a powerful and heroic feel.",
    "an artistic over-the-shoulder shot, creating a sense of story."
];

export const LIGHTING_STYLES = [
    "during the magical golden hour, with warm, soft light.",
    "with soft, diffused daylight on a slightly overcast day for a flattering look.",
    "with dramatic backlighting that creates a beautiful halo effect.",
    "in the gentle, warm light of lanterns or candles for an evening scene.",
    "with vibrant, colorful lighting as if from a local festival or market.",
    "with soft light filtering through a window or doorway."
];

// --- Helper Functions ---

/**
 * Processes the Gemini API response, extracting the image or throwing an error if none is found.
 * @param response The response from the generateContent call.
 * @returns A data URL string for the generated image.
 */
function processGeminiResponse(response: GenerateContentResponse): string {
    const imagePartFromResponse = response.candidates?.[0]?.content?.parts?.find(part => part.inlineData);

    if (imagePartFromResponse?.inlineData) {
        const { mimeType, data } = imagePartFromResponse.inlineData;
        return `data:${mimeType};base64,${data}`;
    }

    const textResponse = response.text;
    console.error("API did not return an image. Response:", textResponse);
    throw new Error(`The AI model responded with text instead of an image: "${textResponse || 'No text response received.'}"`);
}

/**
 * A wrapper for the Gemini API call that includes a retry mechanism for internal server errors.
 * @param imagePart The image part of the request payload.
 * @param textPart The text part of the request payload.
 * @returns The GenerateContentResponse from the API.
 */
async function callGeminiWithRetry(imagePart: object, textPart: object): Promise<GenerateContentResponse> {
    const maxRetries = 3;
    const initialDelay = 1000;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
            return await ai.models.generateContent({
                model: 'gemini-2.5-flash-image-preview',
                contents: { parts: [imagePart, textPart] },
                config: {
                    responseModalities: [Modality.IMAGE, Modality.TEXT],
                },
            });
        } catch (error) {
            console.error(`Error calling Gemini API (Attempt ${attempt}/${maxRetries}):`, error);
            const errorMessage = error instanceof Error ? error.message : JSON.stringify(error);
            
            const isInternalError = errorMessage.includes('"code":500') || errorMessage.includes('INTERNAL');
            const isRateLimitError = errorMessage.includes('"code":429') || errorMessage.includes('RESOURCE_EXHAUSTED');

            if ((isInternalError || isRateLimitError) && attempt < maxRetries) {
                const delay = initialDelay * Math.pow(2, attempt - 1);
                console.log(`Retriable error detected (${isRateLimitError ? 'Rate Limit' : 'Internal Error'}). Retrying in ${delay}ms...`);
                await new Promise(resolve => setTimeout(resolve, delay));
                continue;
            }
            throw error; // Re-throw if not a retriable error or if max retries are reached.
        }
    }
    // This should be unreachable due to the loop and throw logic above.
    throw new Error("Gemini API call failed after all retries.");
}


/**
 * Generates a culture-styled image from a source image and a country name.
 * @param imageDataUrl A data URL string of the source image (e.g., 'data:image/png;base64,...').
 * @param country The country to guide the image generation.
 * @param specialInstructions Optional user-provided instructions.
 * @param directives An object containing the specific pose, camera shot, and lighting to use.
 * @returns A promise that resolves to a base64-encoded image data URL of the generated image.
 */
export async function generateCulturalImage(
    imageDataUrl: string,
    country: string,
    specialInstructions: string,
    directives: { pose: string; cameraShot: string; lighting: string; }
): Promise<string> {
  const match = imageDataUrl.match(/^data:(image\/\w+);base64,(.*)$/);
  if (!match) {
    throw new Error("Invalid image data URL format. Expected 'data:image/...;base64,...'");
  }
  const [, mimeType, base64Data] = match;

    const imagePart = {
        inlineData: { mimeType, data: base64Data },
    };
    
    const { pose, cameraShot, lighting } = directives;

    let prompt = `As a master photographer, create a stunning, high-quality photograph.
**Crucial Instruction:** The face of the person in the provided image must be preserved with perfect accuracy. Do not change their facial features, expression, or identity.

**Creative Brief:**
1.  **Subject & Attire:** Reimagine the person wearing authentic, detailed, traditional attire from ${country}.
2.  **Setting:** Place them in a beautiful and culturally relevant background from ${country}.
3.  **Pose & Style:** Capture them ${pose}
4.  **Photography:** This should be ${cameraShot}, captured ${lighting}
5.  **Overall Mood:** The final image should be artistic, natural, and evocative, looking like a professional photograph.`;

    if (specialInstructions && specialInstructions.trim()) {
        prompt += `\n**User's Special Instructions:** Also, follow these special instructions: ${specialInstructions}.`;
    }
    
    const textPart = { text: prompt };

    try {
        console.log(`Attempting generation for ${country} with instructions: "${specialInstructions}"...`);
        const response = await callGeminiWithRetry(imagePart, textPart);
        return processGeminiResponse(response);
    } catch (error) {
        const errorMessage = error instanceof Error ? error.message : JSON.stringify(error);
        console.error("An unrecoverable error occurred during image generation.", error);
        throw new Error(`The AI model failed to generate an image. Details: ${errorMessage}`);
    }
}