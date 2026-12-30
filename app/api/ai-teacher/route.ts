import { NextResponse } from 'next/server';

export async function POST(request: Request) {
  try {
    const { text, passcode } = await request.json();

    if (!process.env.APP_PASSCODE || passcode !== process.env.APP_PASSCODE) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (!text) {
      return NextResponse.json({ error: 'Text is required' }, { status: 400 });
    }

    const apiKey = process.env.openrouter_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: 'OpenRouter API Key not configured' }, { status: 500 });
    }

    const prompt = `แปลและสอนอังกฤษ
ประโยคคือ: "${text}"`;

    const models = [
      "openai/gpt-oss-120b:free",
      "openai/gpt-oss-20b:free",
      "google/gemma-4-31b-it:free",
      "google/gemma-4-26b-a4b-it:free",
      "openrouter/free" // Final fallback
    ];


    let lastError = null;
    let successData = null;
    let usedModel = "";

    for (const modelId of models) {
      try {
        console.log(`Attempting AI Teacher with model: ${modelId}`);
        const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
            'HTTP-Referer': 'https://english-web.local',
            'X-Title': 'English Web Teacher',
          },
          body: JSON.stringify({
            model: modelId,
            messages: [
              { role: "user", content: prompt }
            ]
          })
        });

        const data = await response.json();

        if (response.ok) {
          successData = data;
          usedModel = modelId;
          console.log(`Successfully used model: ${modelId}`);
          break;
        } else {
          console.warn(`Model ${modelId} failed:`, data.error?.message || response.statusText);
          lastError = data.error?.message || `Status ${response.status}`;
        }
      } catch (err: any) {
        console.error(`Error with model ${modelId}:`, err.message);
        lastError = err.message;
      }
    }

    if (!successData) {
      return NextResponse.json({ error: lastError || 'All AI models failed' }, { status: 500 });
    }

    const aiResponse = successData.choices?.[0]?.message?.content || 'No response from AI';

    return NextResponse.json({
      explanation: aiResponse,
      model: usedModel
    });


  } catch (error) {
    console.error('AI Teacher Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
