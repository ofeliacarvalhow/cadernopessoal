"use client";

import type { ReactNode } from "react";
import { FxLayers } from "./ui";

/**
 * A janela inteira é a TV: as bordas do navegador viram o gabinete,
 * com a tela levemente curva no meio e a faixa de cores logo abaixo dela.
 */
export function TvFrame({ children, screenClassName = "" }: { children: ReactNode; screenClassName?: string }) {
  return (
    <main className="tv" aria-live="polite">
      <div className="tv-cabinet" aria-hidden />
      <div className="tv-recess" aria-hidden />
      <div className={`tv-screen ${screenClassName}`}>
        <div className="tv-content">{children}</div>
        <div className="tv-scan" aria-hidden />
        <div className="tv-glass" aria-hidden />
      </div>
      <div className="tv-bars" aria-hidden />
      <div className="tv-panel" aria-hidden>
        <span className="tv-badge">MIRAVISION</span>
        <span className="tv-slot" />
        <span className="tv-buttons">
          <span />
          <span />
          <span className="tv-power" />
        </span>
      </div>
      <FxLayers />
    </main>
  );
}

/** pane de sinal: a faixa de cores estoura para os lados até as bordas e sobe até o topo da tela */
export function SignalPane({ failing = false }: { failing?: boolean }) {
  const slices = [
    { top: 0, h: 14, d: 2.3, x: 2.2 },
    { top: 14, h: 9, d: 1.7, x: -3.4 },
    { top: 23, h: 18, d: 3.1, x: 1.1 },
    { top: 41, h: 6, d: 1.3, x: -6.5 },
    { top: 47, h: 21, d: 2.7, x: 0.8 },
    { top: 68, h: 8, d: 1.1, x: 4.6 },
    { top: 76, h: 16, d: 2.1, x: -1.6 },
    { top: 92, h: 8, d: 0.9, x: 7.5 },
  ];
  return (
    <div className={`pane ${failing ? "pane-fail" : ""}`} aria-hidden>
      <div className="pane-grow">
        {slices.map((s, i) => (
          <div
            key={i}
            className="pane-slice"
            style={
              {
                top: `${s.top}%`,
                height: `${s.h + 0.6}%`,
                "--dx": `${s.x}%`,
                animationDuration: `${s.d}s`,
                animationDelay: `${1.1 + i * 0.13}s`,
                backgroundPosition: `0 ${-s.top * 10}%`,
              } as React.CSSProperties
            }
          />
        ))}
        <div className="pane-noise" />
        <div className="pane-tear" />
      </div>
    </div>
  );
}
