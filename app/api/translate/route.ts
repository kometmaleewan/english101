import { NextResponse } from 'next/server';

// สร้าง Rate Limiter แบบง่ายใน Memory (จำกัด 20 Request / 1 นาที ต่อ IP)
const rateLimitMap = new Map();

// ฟังก์ชันสำหรับแบ่งข้อความที่ยาวเกินไปให้สั้นลงโดยพยายามตัดตามช่องว่าง
function chunkTextToFit(text: string, maxLength: number = 400): string[] {
    if (text.length <= maxLength) return [text];
    
    const chunks = [];
    let currentChunk = '';
    const words = text.split(' ');
    
    for (const word of words) {
        if ((currentChunk + word).length > maxLength) {
            chunks.push(currentChunk.trim());
            currentChunk = word + ' ';
        } else {
            currentChunk += word + ' ';
        }
    }
    if (currentChunk.trim()) {
        chunks.push(currentChunk.trim());
    }
    return chunks;
}

export async function POST(request: Request) {
  try {
    // --- [ ป้องกันชั้นที่ 1: Rate Limiting ] ---
    const ip = request.headers.get('x-forwarded-for') || 'anonymous_ip';
    const currentTime = Date.now();
    const userLimit = rateLimitMap.get(ip) || { count: 0, lastReset: currentTime };
    
    // รีเซ็ตจำนวนนับทุกๆ 1 นาที (60,000 ms)
    if (currentTime - userLimit.lastReset > 60000) {
        userLimit.count = 0;
        userLimit.lastReset = currentTime;
    }
    
    if (userLimit.count >= 20) {
        return NextResponse.json({ error: 'คุณส่งคำขอมากเกินไป กรุณารอสักครู่' }, { status: 429 });
    }
    userLimit.count += 1;
    rateLimitMap.set(ip, userLimit);

    // --- [ ป้องกันชั้นที่ 2: Input Validation ] ---
    const body = await request.json();
    const texts = body.texts; // เปลี่ยนมารับค่าเป็น Array ของข้อความ
    const passcode = body.passcode;

    // --- [ Authentication ] ---
    if (!process.env.APP_PASSCODE || passcode !== process.env.APP_PASSCODE) {
        return NextResponse.json({ error: 'ACCESS DENIED: รหัสผ่านไม่ถูกต้อง หรือ ไม่ได้รับอนุญาต' }, { status: 401 });
    }

    if (!texts || !Array.isArray(texts) || texts.length === 0) {
        return NextResponse.json({ error: 'รูปแบบข้อมูลไม่ถูกต้อง' }, { status: 400 });
    }

    if (texts.length > 50) {
        return NextResponse.json({ error: 'ประโยคเยอะเกินไป (สูงสุด 50 ประโยคต่อครั้ง)' }, { status: 400 });
    }

    // นับตัวอักษรรวมทั้งหมดต้องไม่เกิน 100000 ตัว
    const totalLength = texts.join('').length;
    if (totalLength > 100000) {
        return NextResponse.json({ error: 'ข้อความยาวเกินไป (สูงสุด 100,000 ตัวอักษร)' }, { status: 400 });
    }

    // --- [ ขั้นตอนที่ 3: ส่งแปลภาษา ] ---
    const apiKey = process.env.DEEPL_API_KEY;

    if (!apiKey) {
      // กรณีใช้ MyMemory (ต้อง Loop เพราะ MyMemory ไม่รองรับการแปลทีละหลายประโยค)
      const translatedTexts = [];
      for (const text of texts) {
          // ป้องกันปัญหา MyMemory ฟ้อง 500 QUERY LENGTH LIMIT EXCEEDED
          // ถ้าข้อความยาวเกินไป ให้หั่นข้อความก่อนส่งให้ MyMemory แล้วนำกลับมาต่อกัน (ลดเหลือ 250 เพราะรวม URL Encoding ด้วย)
          const safeChunks = chunkTextToFit(text, 250);
          const chunkTranslations = [];
          
          for (const chunk of safeChunks) {
              const fallback = await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(chunk)}&langpair=en|th`);
              const data = await fallback.json();
              chunkTranslations.push(data.responseData?.translatedText || '');
          }
          translatedTexts.push(chunkTranslations.join(' '));
      }
      return NextResponse.json({ translatedTexts });
    }

    // กรณีใช้ DeepL (ส่ง Array ไปแปลรวดเดียวได้เลย ประสิทธิภาพดีมาก)
    const response = await fetch('https://api-free.deepl.com/v2/translate', {
      method: 'POST',
      headers: {
        'Authorization': `DeepL-Auth-Key ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        text: texts, // ส่ง Array ของประโยคไปเลย
        target_lang: 'TH'
      })
    });

    if (!response.ok) {
        throw new Error(`API Error: ${response.status}`);
    }

    const data = await response.json();
    // ดึงเฉพาะข้อความที่แปลแล้วออกมาเป็น Array
    const translatedTexts = data.translations.map((t: any) => t.text);
    
    return NextResponse.json({ translatedTexts });

  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: 'ระบบแปลภาษาขัดข้อง' }, { status: 500 });
  }
}
