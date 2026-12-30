import { NextResponse } from 'next/server';

export async function POST(request: Request) {
  const { passcode } = await request.json().catch(() => ({ passcode: '' }));
  const ok = Boolean(process.env.APP_PASSCODE) && passcode === process.env.APP_PASSCODE;
  return NextResponse.json({ ok }, { status: ok ? 200 : 401 });
}
