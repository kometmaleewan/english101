'use client';

import { useState, useEffect } from 'react';
import nlp from 'compromise';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

// กำหนดประเภทข้อมูลสำหรับคำศัพท์
interface WordData {
  word: string;
  pos: string;
  meanings: string[];
  translation: string;
}

export default function Home() {
  const [inputText, setInputText] = useState('');
  
  // State สำหรับ Pagination
  const [chunkPages, setChunkPages] = useState<string[][]>([]);
  const [currentPageIndex, setCurrentPageIndex] = useState(0);
  const [translatedPages, setTranslatedPages] = useState<Record<number, { eng: string; th: string }[]>>({});
  
  const [isLoading, setIsLoading] = useState(false);

  // State สำหรับเก็บเสียงพูด (TTS) ล่วงหน้า
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);

  // State สำหรับ Popup พจนานุกรม
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [wordLoading, setWordLoading] = useState(false);
  const [selectedWordData, setSelectedWordData] = useState<WordData | null>(null);

  // State สำหรับปุ่ม Back to Top
  const [showScrollTop, setShowScrollTop] = useState(false);

  // State สำหรับ Authentication (ป้องกันการโจมตีเว็บ)
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [passcodeInput, setPasscodeInput] = useState('');

  // State สำหรับ AI Teacher
  const [aiExplanations, setAiExplanations] = useState<Record<string, { translation: string, explanation: string }>>({});
  const [aiLoadingState, setAiLoadingState] = useState<Record<string, boolean>>({});

  // โหลดเสียงพูด (Voices) ทันทีที่หน้าเว็บโหลดเสร็จ
  useEffect(() => {
    const loadVoices = () => {
      setAvailableVoices(window.speechSynthesis.getVoices());
    };

    loadVoices();
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }

    // ตรวจสอบการ Scroll เพื่อแสดง/ซ่อนปุ่ม Back to Top
    const handleScroll = () => {
      const scrollY = window.scrollY || document.documentElement.scrollTop;
      if (scrollY > 200) {
        setShowScrollTop(true);
      } else {
        setShowScrollTop(false);
      }
    };

    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const processText = async () => {
    if (!inputText.trim()) return;
    
    // เคลียร์ค่าเดิม
    setChunkPages([]);
    setTranslatedPages({});
    setCurrentPageIndex(0);

    // เปลี่ยนวิธี Clean: ป้องกันการนำ \n ไปรวมร่างเป็นช่องว่างปกติ เพื่อให้แยกบรรทัดได้
    // แปลงช่องว่างหลายตัว (ยกเว้นขึ้นบรรทัดใหม่) เป็นช่องว่างเดียว
    const cleanedText = inputText.replace(/[ \t]+/g, ' ').trim();

    // ขั้นที่ 1: หั่นข้อความเบื้องต้นด้วยการขึ้นบรรทัดใหม่ (\n)
    const rawLines = cleanedText.split(/\n+/).map(line => line.trim()).filter(line => line.length > 0);

    let engChunks: string[] = [];

    // ขั้นที่ 2: ในแต่ละบรรทัด ค่อยให้ nlp แบ่งประโยคอีกที
    for (const line of rawLines) {
      let sentences = nlp(line).sentences().out('array') as string[];
      if (!sentences || sentences.length === 0) {
        // Fallback หาประโยคไม่เจอแบบฉลาด ให้สับด้วย Regex หรือเหมาเป็น 1 ประโยค
        sentences = [line];
      }
      engChunks.push(...sentences.map(s => s.trim()).filter(s => s.length > 0));
    }

    // ขั้นที่ 3: ป้องกันกรณี "ประโยคเดียว" ที่ยาวมหาศาล (ยาวกว่า 1000 อักษร)
    // ให้บังคับหั่นด้วยช่องว่าง เพื่อไม่ให้ก้อนเดียวดันทะลุเพดาน Pagination
    const MAX_SINGLE_CHUNK_LENGTH = 1000;
    const finalChunks: string[] = [];
    
    engChunks.forEach(chunk => {
      if (chunk.length <= MAX_SINGLE_CHUNK_LENGTH) {
        finalChunks.push(chunk);
      } else {
        const words = chunk.split(' ');
        let tempStr = '';
        for (const w of words) {
          if ((tempStr + w).length > MAX_SINGLE_CHUNK_LENGTH) {
            finalChunks.push(tempStr.trim());
            tempStr = w + ' ';
          } else {
            tempStr += w + ' ';
          }
        }
        if (tempStr.trim()) finalChunks.push(tempStr.trim());
      }
    });

    if (finalChunks.length === 0) return;

    // ขั้นที่ 4: สร้าง Pages โดยกำหนด Limit ตามเงื่อนไขความยาวรวม
    const pages: string[][] = [];
    let currentPageChunks: string[] = [];
    let currentPageLength = 0;
    
    const DEFAULT_PAGE_LENGTH = 2000;
    const FIRST_PAGE_LIMIT = cleanedText.length > 5000 ? 500 : DEFAULT_PAGE_LENGTH;

    finalChunks.forEach(chunk => {
      const limitForCurrentPage = pages.length === 0 ? FIRST_PAGE_LIMIT : DEFAULT_PAGE_LENGTH;

      // ถ้าหน้าปัจจุบันความยาวเกิน (หรือเกิน 50 ประโยค) ให้ปัดขึ้นหน้าใหม่
      if ((currentPageLength + chunk.length > limitForCurrentPage || currentPageChunks.length >= 30) && currentPageChunks.length > 0) {
        pages.push(currentPageChunks);
        currentPageChunks = [chunk];
        currentPageLength = chunk.length;
      } else {
        currentPageChunks.push(chunk);
        currentPageLength += chunk.length;
      }
    });
    if (currentPageChunks.length > 0) pages.push(currentPageChunks);

    setChunkPages(pages);

    // ทำการแปลหน้าแรก (index = 0) ทันที
    await translatePage(0, pages);
  };

  const translatePage = async (pageIndex: number, pagesToUse: string[][] = chunkPages) => {
    if (pageIndex >= pagesToUse.length) return;

    setIsLoading(true);
    const chunksToTranslate = pagesToUse[pageIndex];

    try {
      const res = await fetch('/api/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ texts: chunksToTranslate, passcode: passcodeInput })
      });

      const data = await res.json();

      if (!res.ok) {
        alert(`[ERROR]: ${data.error}`);
        return;
      }

      const results = chunksToTranslate.map((eng, index) => ({
        eng: eng,
        th: data.translatedTexts[index] || '(แปลไม่สำเร็จ)'
      }));

      setTranslatedPages(prev => ({ ...prev, [pageIndex]: results }));
    } catch (error) {
      alert('[ERROR]: ไม่สามารถเชื่อมต่อกับเซิร์ฟเวอร์ได้');
    } finally {
      setIsLoading(false);
    }
  };

  const handlePageChange = async (newIndex: number) => {
    if (newIndex < 0 || newIndex >= chunkPages.length) return;
    setCurrentPageIndex(newIndex);
    
    // ถ้ายังไม่มีข้อมูลแปลของหน้านี้ ค่อยเรียก translatePage
    if (!translatedPages[newIndex]) {
      await translatePage(newIndex, chunkPages);
    }
  };

  const clearText = () => {
    setInputText('');
    setChunkPages([]);
    setCurrentPageIndex(0);
    setTranslatedPages({});
    setAiExplanations({});
    setAiLoadingState({});
  };

  const handleAITeacher = async (text: string) => {
    if (aiLoadingState[text]) return;
    
    setAiLoadingState(prev => ({ ...prev, [text]: true }));
    try {
      const res = await fetch('/api/ai-teacher', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, passcode: passcodeInput })
      });
      const data = await res.json();
      if (res.ok) {
        const fullText = data.explanation || '';
        
        // ลองสกัดคำแปลที่เป็นธรรมชาติจากก้อน Markdown (Section 5)
        // ปรับ Regex ให้รองรับทั้งแบบมี ** และไม่มี
        const naturalMatch = fullText.match(/แปลแบบเป็นธรรมชาติ:?\s*\**\s*(.*?)(?:\n|$)/);
        let translation = naturalMatch ? naturalMatch[1].trim() : '';
        
        // ล้างสัญลักษณ์ Markdown ที่อาจติดมา (เช่น ** หรือ *)
        translation = translation.replace(/[\*\_~`]/g, '').trim();
        
        setAiExplanations(prev => ({ 
          ...prev, 
          [text]: { translation, explanation: fullText } 
        }));
      } else {
        alert(data.error || 'AI Teacher failed');
      }
    } catch (error) {
      alert('Error connecting to AI Teacher');
    } finally {
      setAiLoadingState(prev => ({ ...prev, [text]: false }));
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text).then(() => {
      alert('Copied to clipboard!');
    }).catch(err => {
      console.error('Failed to copy: ', err);
    });
  };

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const speak = (text: string) => {
    if (!text) return;
    const utterance = new SpeechSynthesisUtterance(text);

    utterance.rate = 0.5;
    utterance.pitch = 1.0;

    const preferredVoiceName = "Samantha";

    // ดึงเสียงจาก state ที่โหลดเตรียมไว้แล้ว (แก้ปัญหาเสียงไม่ออกในครั้งแรก)
    let selectedVoice = availableVoices.find(voice => voice.name === preferredVoiceName);

    if (!selectedVoice) {
      selectedVoice = availableVoices.find(voice =>
        (voice.lang.includes('en-GB') || voice.lang.includes('en-US')) &&
        voice.name.toLowerCase().includes('female')
      );
    }

    if (!selectedVoice) {
      selectedVoice = availableVoices.find(voice => voice.lang.startsWith('en'));
    }

    if (selectedVoice) {
      utterance.voice = selectedVoice;
    }

    window.speechSynthesis.speak(utterance);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!isLoading && inputText.trim()) {
        processText();
      }
    }
  };

  const handleWordClick = async (rawWord: string) => {
    // ปรับ Regex ให้รองรับเครื่องหมาย ' และ - เพื่อไม่ให้คำวิบัติ (เช่น don't, well-known)
    const cleanWord = rawWord.replace(/[^a-zA-Z'-]/g, '');
    if (!cleanWord) return;

    setIsModalOpen(true);
    setWordLoading(true);
    setSelectedWordData(null);

    try {
      const dictRes = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${cleanWord}`);
      let pos = 'unknown';
      let meanings: string[] = [];

      if (dictRes.ok) {
        const dictData = await dictRes.json();
        const firstMeaning = dictData[0]?.meanings[0];
        if (firstMeaning) {
          pos = firstMeaning.partOfSpeech;
          meanings = firstMeaning.definitions.slice(0, 2).map((d: any) => d.definition);
        }
      } else {
        meanings = ['(Definition not found in public dictionary)'];
      }

      // แปลคำศัพท์นั้นเป็นภาษาไทย
      const thRes = await fetch('/api/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // ส่งคำศัพท์ 1 คำเข้าไปในรูปแบบ Array พร้อมกับ Passcode ป้องกัน API
        body: JSON.stringify({ texts: [cleanWord], passcode: passcodeInput })
      });
      const thData = await thRes.json();
      // ดึงคำแปลคำแรกออกมา
      const thTranslation = thData.translatedTexts?.[0];

      setSelectedWordData({
        word: cleanWord.toLowerCase(),
        pos: pos,
        meanings: meanings,
        translation: thTranslation || 'ไม่สามารถแปลได้'
      });

    } catch (error) {
      setSelectedWordData({
        word: cleanWord,
        pos: 'error',
        meanings: ['Failed to connect to dictionary service.'],
        translation: 'เกิดข้อผิดพลาดในการแปล'
      });
    } finally {
      setWordLoading(false);
    }
  };

  const unlock = async () => {
    const res = await fetch('/api/unlock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode: passcodeInput })
    });
    if (res.ok) {
      setIsAuthenticated(true);
    } else {
      alert('[ACCESS DENIED]: Incorrect Passcode');
      setPasscodeInput('');
    }
  };

  // --- [ Auth Check Screen ] ---
  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-black text-white flex items-center justify-center font-mono p-4 md:p-8">
        <div className="border border-white bg-black p-8 w-full max-w-md space-y-6">
          <div className="text-center border-b border-gray-800 pb-4">
            <h1 className="text-2xl font-bold tracking-widest text-red-500 mb-2">[ RESTRICTED AREA ]</h1>
            <p className="text-gray-400 text-sm">AUTHORIZED PERSONNEL ONLY</p>
          </div>
          <div className="space-y-4">
            <div className="flex flex-col gap-2">
              <label className="text-sm text-gray-300 uppercase tracking-wider">
                <span className="text-red-500 font-bold mr-2">&gt;</span>Enter Passcode:
              </label>
              <input
                type="password"
                className="w-full bg-zinc-900 border border-gray-700 text-white text-center text-xl p-3 focus:outline-none focus:border-white focus:bg-black transition-colors tracking-[1em]"
                value={passcodeInput}
                onChange={(e) => setPasscodeInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    void unlock();
                  }
                }}
                autoFocus
              />
            </div>
            <button
              onClick={() => {
                void unlock();
              }}
              className="w-full bg-white text-black border border-white p-3 font-bold hover:bg-red-600 hover:text-white hover:border-red-600 transition-all uppercase tracking-widest mt-2"
            >
              Verify &amp; Enter
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-black text-white p-4 md:p-8 font-mono">
      <div className="max-w-4xl mx-auto space-y-6">

        <header className="text-center space-y-1 mt-6">
          <p className="text-xl md:text-2xl font-bold tracking-wider leading-none">
            {`--> [ EN to TH ] <--`}
          </p>
          <p className="text-gray-400 text-xs md:text-sm">녹차를 마시고 싶어요! (by_moew_moewww!)</p>
        </header>

        <div className="border border-white bg-black p-4 md:p-5">
          <div className="flex items-center gap-2 mb-3 text-sm text-gray-300">
            <span className="font-bold text-white">$</span>
            <span>input_area --longtext</span>
          </div>
          <div className="relative">
            <textarea
              className="w-full bg-transparent text-white placeholder-gray-600 resize-y outline-none min-h-[140px] text-lg leading-relaxed font-mono pr-10"
              placeholder="[ user@box:en_text ]$ วางข้อความที่นี่... "
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={handleKeyDown}
            />
            {inputText && (
              <button
                onClick={clearText}
                className="absolute top-2 right-2 text-gray-500 hover:text-white transition-colors focus:outline-none p-1"
                title="clear_input"
              >
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-5 h-5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            )}
          </div>
          <div className="flex justify-end mt-4">
            <button
              onClick={processText}
              disabled={isLoading || !inputText.trim()}
              className="bg-black text-white border border-white px-5 py-1.5 rounded-none font-bold hover:bg-white hover:text-black transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 focus:outline-none"
            >
              {isLoading ? '> LOADING...' : '[ PROCESS ]'}
            </button>
          </div>
        </div>

        {chunkPages.length > 0 && (
          <div className="space-y-4 pb-12">
            <div className="flex items-center justify-between mb-2 text-sm text-gray-300">
              <div className="flex items-center gap-2">
                <span className="font-bold text-white">$</span>
                <span>parsed_output --page {currentPageIndex + 1}/{chunkPages.length}</span>
              </div>
            </div>

            {/* แสดงผลเนื้อหาของหน้าที่เลือก */}
            {translatedPages[currentPageIndex] ? (
              translatedPages[currentPageIndex].map((item, index) => (
                <div key={index} className="border border-white p-5">
                  <div className="flex flex-col md:flex-row items-start gap-4 md:gap-5">
                    <div className="flex-1 w-full text-base md:text-lg">

                      {/* ภาษาอังกฤษ (คลิกได้) */}
                      <p className="font-medium text-white leading-relaxed mb-1.5">
                        (en) -&gt; {' '}
                        {item.eng.split(' ').map((word, wordIndex) => (
                          <span key={wordIndex}>
                            <span
                              className="hover:underline hover:cursor-pointer decoration-white decoration-2 transition-all"
                              onClick={() => handleWordClick(word)}
                            >
                              {word}{' '}
                            </span>
                            {/* 💡 เพิ่มเงื่อนไข: ถ้าคำนี้มีเครื่องหมาย , ให้แทรก <br /> เพื่อขึ้นบรรทัดใหม่ */}
                            {word.includes(',') && <br />}
                          </span>
                        ))}
                      </p>

                      <p className="text-gray-400 leading-relaxed">
                        (th) -&gt; {item.th}
                      </p>
                    </div>
                    <div className="flex flex-col gap-2">
                      <button
                        onClick={() => speak(item.eng)}
                        className="flex-shrink-0 p-1.5 border border-white text-white hover:bg-white hover:text-black transition-colors focus:outline-none"
                        title="listen_tts"
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M19.114 5.636a9 9 0 0 1 0 12.728M16.463 8.288a5.25 5.25 0 0 1 0 7.424M6.75 8.25l4.72-4.72a.75.75 0 0 1 1.28.53v15.88a.75.75 0 0 1-1.28.53l-4.72-4.72H4.51c-.88 0-1.704-.507-1.938-1.354A9.01 9.01 0 0 1 2.25 12c0-.83.112-1.633.322-2.396C2.806 8.756 3.63 8.25 4.51 8.25H6.75z" />
                        </svg>
                      </button>
                      <button
                        onClick={() => handleAITeacher(item.eng)}
                        disabled={aiLoadingState[item.eng]}
                        className={`flex-shrink-0 p-1.5 border border-white text-white hover:bg-blue-600 hover:border-blue-600 transition-colors focus:outline-none ${aiLoadingState[item.eng] ? 'animate-pulse bg-blue-900' : ''}`}
                        title="ai_teacher"
                      >
                        {aiLoadingState[item.eng] ? (
                          <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                        ) : (
                          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 002.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.455 2.456L21.75 6l-1.035.259a3.375 3.375 0 00-2.456 2.456zM16.894 20.567L16.5 21.75l-.394-1.183a2.25 2.25 0 00-1.423-1.423L13.5 18.75l1.183-.394a2.25 2.25 0 001.423-1.423l.394-1.183.394 1.183a2.25 2.25 0 001.423 1.423l1.183.394-1.183.394a2.25 2.25 0 00-1.423 1.423z" />
                          </svg>
                        )}
                      </button>
                    </div>
                  </div>
                  {/* AI Teacher Explanation Display */}
                  {aiExplanations[item.eng] && (
                    <div className="mt-4 border border-blue-500/30 bg-blue-500/5 overflow-hidden rounded-none animate-in fade-in slide-in-from-top-4 duration-500">
                      <div className="flex items-center justify-between bg-blue-500/10 px-4 py-2 border-b border-blue-500/30">
                        <div className="flex items-center gap-2 text-blue-400 text-[10px] font-black uppercase tracking-[0.2em]">
                          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor" className="w-3.5 h-3.5">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z" />
                          </svg>
                          AI_TEACHER_LOG :: LESSON_DATA
                        </div>
                        <button 
                          onClick={() => copyToClipboard(`${aiExplanations[item.eng].translation}\n\n${aiExplanations[item.eng].explanation}`)}
                          className="text-blue-400 hover:text-white transition-colors p-1"
                          title="copy_lesson"
                        >
                          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-4 h-4">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 17.25v3.375c0 .621-.504 1.125-1.125 1.125h-9.75a1.125 1.125 0 01-1.125-1.125V7.875c0-.621.504-1.125 1.125-1.125H6.75a9.06 9.06 0 011.5.124m7.5 10.376h3.375c.621 0 1.125-.504 1.125-1.125V11.25c0-4.46-3.243-8.161-7.5-8.876a9.06 9.06 0 00-1.5-.124H9.375c-.621 0-1.125.504-1.125 1.125v3.5m7.5 10.375H9.375a1.125 1.125 0 01-1.125-1.125v-9.25m12 6.625v-1.875a3.375 3.375 0 00-3.375-3.375h-1.5a1.125 1.125 0 01-1.125-1.125v-1.5a3.375 3.375 0 00-3.375-3.375H9.75" />
                          </svg>
                        </button>
                      </div>
                      
                      <div className="p-4 space-y-4">
                        {aiExplanations[item.eng].translation && (
                          <div className="border-l-2 border-blue-500 pl-4 py-1">
                            <p className="text-xs text-blue-400 font-bold uppercase mb-1 tracking-wider">AI Translation</p>
                            <p className="text-white text-lg font-bold leading-tight">
                              {aiExplanations[item.eng].translation}
                            </p>
                          </div>
                        )}
                        
                        <div className="space-y-2">
                          <p className="text-xs text-blue-400 font-bold uppercase tracking-wider">Analysis & Full Lesson</p>
                          <div className="prose prose-invert max-w-none text-gray-300 text-sm leading-relaxed font-sans bg-black/20 p-4 border border-white/5">
                            <ReactMarkdown 
                              remarkPlugins={[remarkGfm]}
                              components={{
                                h1: ({node, ...props}) => <h1 className="text-blue-400 font-bold text-lg mb-2 mt-4" {...props} />,
                                h2: ({node, ...props}) => <h2 className="text-blue-400 font-bold text-base mb-2 mt-4" {...props} />,
                                h3: ({node, ...props}) => <h3 className="text-blue-300 font-bold text-sm mb-1 mt-3" {...props} />,
                                p: ({node, ...props}) => <p className="mb-2" {...props} />,
                                ul: ({node, ...props}) => <ul className="list-disc list-inside mb-3 space-y-1" {...props} />,
                                li: ({node, ...props}) => <li className="ml-2" {...props} />,
                                strong: ({node, ...props}) => <strong className="text-white font-bold" {...props} />,
                                em: ({node, ...props}) => <em className="text-gray-400 italic" {...props} />,
                              }}
                            >
                              {aiExplanations[item.eng].explanation}
                            </ReactMarkdown>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ))
            ) : (
              <div className="border border-gray-600 p-5 text-gray-400 font-mono animate-pulse flex flex-col items-center justify-center min-h-[150px]">
                <div className="text-lg">&gt;&nbsp;LOADING_TRANSLATION_PAGE_{currentPageIndex + 1}...</div>
                <div className="text-sm mt-2">please wait while syncing with server</div>
              </div>
            )}

            {/* Pagination Controls */}
            {chunkPages.length > 1 && (
              <div className="flex flex-wrap gap-2 mt-6 pt-4 border-t border-gray-800 justify-center md:justify-start">
                <button
                  onClick={() => handlePageChange(currentPageIndex - 1)}
                  disabled={currentPageIndex === 0 || isLoading}
                  className="w-10 h-10 flex items-center justify-center bg-zinc-800 text-white hover:bg-zinc-700 transition-colors disabled:opacity-30 disabled:cursor-not-allowed font-bold rounded-sm"
                >
                  &lt;
                </button>

                {(() => {
                  const total = chunkPages.length;
                  const current = currentPageIndex + 1;
                  let pagesArray: (number | string)[] = [];

                  if (total <= 5) {
                    pagesArray = Array.from({ length: total }, (_, i) => i + 1);
                  } else if (current <= 3) {
                    pagesArray = [1, 2, 3, 4, '...', total];
                  } else if (current >= total - 2) {
                    pagesArray = [1, '...', total - 3, total - 2, total - 1, total];
                  } else {
                    pagesArray = [1, '...', current - 1, current, current + 1, '...', total];
                  }

                  return pagesArray.map((pageNum, idx) => {
                    if (pageNum === '...') {
                      return (
                        <div key={idx} className="w-10 h-10 flex items-center justify-center bg-zinc-800 text-white font-bold rounded-sm opacity-80 cursor-default">
                          ...
                        </div>
                      );
                    }
                    
                    const isCurrent = pageNum === current;
                    return (
                      <button
                        key={idx}
                        onClick={() => handlePageChange((pageNum as number) - 1)}
                        disabled={isLoading}
                        className={`w-10 h-10 flex items-center justify-center font-bold rounded-sm transition-colors \${
                          isCurrent 
                            ? 'bg-red-600 text-white' 
                            : 'bg-zinc-800 text-white hover:bg-zinc-700'
                        }`}
                      >
                        {pageNum}
                      </button>
                    );
                  });
                })()}

                <button
                  onClick={() => handlePageChange(currentPageIndex + 1)}
                  disabled={currentPageIndex === chunkPages.length - 1 || isLoading}
                  className="w-10 h-10 flex items-center justify-center bg-zinc-800 text-white hover:bg-zinc-700 transition-colors disabled:opacity-30 disabled:cursor-not-allowed font-bold rounded-sm"
                >
                  &gt;
                </button>
              </div>
            )}
          </div>
        )}

        {isModalOpen && (
          <div
            className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-50"
            onClick={() => setIsModalOpen(false)}
          >
            <div
              className="border border-white bg-black p-6 w-full max-w-lg"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex justify-between items-center mb-4">
                <div className="flex items-center gap-2">
                  <h2 className="text-2xl font-bold text-white leading-none">
                    [ {selectedWordData?.word || '...'} ]
                  </h2>
                  {!wordLoading && selectedWordData && (
                    <button
                      onClick={() => speak(selectedWordData.word)}
                      className="flex-shrink-0 p-1.5 border border-white text-white hover:bg-white hover:text-black transition-colors focus:outline-none"
                      title="listen_lookup_tts"
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M19.114 5.636a9 9 0 0 1 0 12.728M16.463 8.288a5.25 5.25 0 0 1 0 7.424M6.75 8.25l4.72-4.72a.75.75 0 0 1 1.28.53v15.88a.75.75 0 0 1-1.28.53l-4.72-4.72H4.51c-.88 0-1.704-.507-1.938-1.354A9.01 9.01 0 0 1 2.25 12c0-.83.112-1.633.322-2.396C2.806 8.756 3.63 8.25 4.51 8.25H6.75z" />
                      </svg>
                    </button>
                  )}
                </div>
                <button
                  onClick={() => setIsModalOpen(false)}
                  className="text-white border border-white px-3 py-1 text-sm font-bold hover:bg-white hover:text-black transition-colors"
                >
                  X [CLOSE]
                </button>
              </div>

              {wordLoading ? (
                <div className="text-white animate-pulse py-4 font-mono">
                  {'>'} fetching_dictionary_data...
                </div>
              ) : selectedWordData ? (
                <div className="space-y-4 font-mono">
                  <div className="text-sm text-gray-400">
                    <span className="font-bold text-white">pos:</span> {selectedWordData.pos}
                  </div>
                  <div>
                    <span className="font-bold text-white uppercase text-sm">def:</span>
                    <ul className="list-inside list-disc mt-1 space-y-1 text-gray-300 text-sm">
                      {selectedWordData.meanings.map((m, i) => (
                        <li key={i}>{m}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="pt-3 border-t border-gray-700">
                    <span className="font-bold text-white uppercase text-sm">th_trans:</span>
                    <p className="text-white font-bold text-lg mt-1">
                      {selectedWordData.translation}
                    </p>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        )}
      </div>

      {/* ปุ่ม Back to Top */}
      {showScrollTop && (
        <button
          onClick={scrollToTop}
          className="fixed bottom-6 right-6 p-3 bg-black border border-white text-white hover:bg-white hover:text-black transition-all z-40 focus:outline-none"
          title="back_to_top"
        >
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-6 h-6">
            <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 15.75l7.5-7.5 7.5 7.5" />
          </svg>
        </button>
      )}
    </div>
  );
}
