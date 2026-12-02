import { useEffect, useState } from 'react';
import { CheckCheck, FileText, Image as ImageIcon, Mic, Play, Send, Smartphone, WifiOff } from 'lucide-react';
import { cn, formatPhone, formatTime } from '../lib/format.js';

const typeLabels = {
  image: 'Gambar',
  video: 'Video',
  audio: 'Audio',
  document: 'Dokumen',
};

function MediaPreview({ type, mediaUrl, caption }) {
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    setBroken(false);
  }, [mediaUrl]);

  if (type === 'text') return null;

  if (type === 'image' && mediaUrl && !broken && /^https?:/i.test(mediaUrl)) {
    return (
      <div className="overflow-hidden rounded-lg border border-black/5">
        <img
          src={mediaUrl}
          alt="Pratinjau media"
          className="max-h-44 w-full object-cover"
          onError={() => setBroken(true)}
        />
        {caption ? <p className="bg-white/70 px-2.5 py-1.5 text-[10.5px] leading-relaxed text-ink-700">{caption}</p> : null}
      </div>
    );
  }

  const Icon = type === 'video' ? Play : type === 'audio' ? Mic : type === 'document' ? FileText : ImageIcon;

  return (
    <div className="rounded-lg border border-black/5 bg-white/70 p-2.5">
      <div className="flex items-center gap-2.5">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-ink-100 text-ink-500">
          <Icon className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <p className="text-[10.5px] font-bold text-ink-700">{typeLabels[type] || 'Media'}</p>
          <p className="truncate text-[9.5px] text-ink-400">{mediaUrl || 'URL media belum diisi'}</p>
        </div>
      </div>
      {caption ? <p className="mt-2 text-[10.5px] leading-relaxed text-ink-700">{caption}</p> : null}
    </div>
  );
}

export default function PhonePreview({
  device,
  message,
  type = 'text',
  mediaUrl,
  contactLabel,
}) {
  const deviceName = device?.name || 'Tristan Gateway';
  const connected = device?.status === 'connected';

  return (
    <div>
      <div className="relative mx-auto w-full max-w-[290px]">
        <div className="pointer-events-none absolute left-1/2 top-6 -z-10 h-[320px] w-[260px] -translate-x-1/2 rounded-full bg-brand-100/70 blur-2xl" />
        <div className="overflow-hidden rounded-[2.2rem] border-[8px] border-ink-950 bg-ink-950 shadow-float">
          <div className="chat-canvas flex min-h-[430px] flex-col">
            <div className="flex items-center gap-2.5 bg-gradient-to-r from-[#075e54] to-[#0b7a67] px-3 pb-3 pt-4 text-white">
              <span className="grid h-8 w-8 place-items-center rounded-full bg-white/15 text-[10px] font-bold">
                {deviceName.slice(0, 2).toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12px] font-bold">{deviceName}</p>
                <p className="flex items-center gap-1 text-[9px] text-emerald-100/80">
                  {connected ? (
                    <>
                      <span className="h-1 w-1 rounded-full bg-emerald-300" /> online · via Tristan
                    </>
                  ) : (
                    <>
                      <WifiOff className="h-2.5 w-2.5" /> perangkat belum terhubung
                    </>
                  )}
                </p>
              </div>
              <span className="text-[13px] opacity-70">⋮</span>
            </div>

            <div className="flex flex-1 flex-col justify-end gap-2 px-2.5 py-3">
              <div className="mx-auto mb-auto w-fit rounded-md bg-white/60 px-2 py-0.5 text-[8px] font-semibold text-ink-500 shadow-sm">
                PRATINJAU PESAN
              </div>

              <div className="ml-auto w-full max-w-[92%] rounded-xl rounded-tr-sm bg-[#d9fdd3] p-2 shadow-sm">
                {message || type !== 'text' || mediaUrl ? (
                  <div className="space-y-1.5">
                    {type !== 'text' ? <MediaPreview type={type} mediaUrl={mediaUrl} caption={message} /> : null}
                    {type === 'text' && message ? (
                      <p className="whitespace-pre-wrap break-words px-1 text-[10.5px] leading-relaxed text-ink-800">
                        {message}
                      </p>
                    ) : null}
                  </div>
                ) : (
                  <p className="px-1 py-1 text-[10px] italic text-ink-400">Pesan Anda akan tampil di sini...</p>
                )}
                <div className="mt-1 flex items-center justify-end gap-1 pr-0.5 text-[8px] text-ink-400">
                  {formatTime(new Date())} WIB <CheckCheck className="h-2.5 w-2.5 text-sky-500" />
                </div>
              </div>

              {contactLabel ? (
                <p className="ml-auto text-[8px] text-ink-500">Dikirim ke {contactLabel}</p>
              ) : (
                <p className="ml-auto text-[8px] text-ink-500">Dikirim ke nomor tujuan</p>
              )}
            </div>

            <div className="flex items-center gap-2 bg-[#f0f2f5] px-2.5 py-2">
              <div className="flex-1 rounded-full bg-white px-3 py-1.5 text-[9px] text-ink-400 shadow-sm">
                Tulis pesan
              </div>
              <span className="grid h-7 w-7 place-items-center rounded-full bg-[#00a884] text-white shadow-sm">
                <Send className="h-3 w-3" />
              </span>
            </div>
          </div>
        </div>
      </div>
      <div className="mt-4 flex items-center justify-center gap-1.5 text-[10px] text-ink-400">
        <Smartphone className="h-3 w-3" />
        Pratinjau tampilan di WhatsApp penerima
      </div>
    </div>
  );
}