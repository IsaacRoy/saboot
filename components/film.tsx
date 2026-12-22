"use client";
import { useRef } from "react";

const CHAPTERS: [string, number][] = [["The problem", 0], ["Before dispatch", 39], ["The dispute", 94], ["Where AI is used", 138], ["Results", 172], ["How it’s built", 218], ["Why Razorpay", 257]];
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export function Film({ src }: { src: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const jump = (s: number) => {
    if (!video.current) return;
    video.current.currentTime = s;
    video.current.play().catch(() => {}); // A second click can interrupt the first; the player shows any real error.
  };
  return (
    <>
      <video ref={video} src={src} poster="/pitch.jpg" controls playsInline preload="metadata" width={1920} height={1080} aria-label="Saboot pitch film, with captions in the picture" />
      <div className="chapters">
        {CHAPTERS.map(([name, s]) => <button key={name} onClick={() => jump(s)}><b>{clock(s)}</b> {name}</button>)}
      </div>
    </>
  );
}
