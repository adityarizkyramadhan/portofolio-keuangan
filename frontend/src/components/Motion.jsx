"use client";

import { useEffect, useRef } from "react";
import { animate, motion } from "framer-motion";

const fmtIDR = (val) =>
  new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(val || 0);

// Angka yang "menghitung" dari nilai sebelumnya ke nilai baru.
export function AnimatedNumber({ value = 0, format = fmtIDR, duration = 0.9 }) {
  const ref = useRef(null);
  const prev = useRef(0);
  useEffect(() => {
    const controls = animate(prev.current, value, {
      duration,
      ease: "easeOut",
      onUpdate: (v) => {
        if (ref.current) ref.current.textContent = format(v);
      }
    });
    prev.current = value;
    return () => controls.stop();
  }, [value, format, duration]);
  return <span ref={ref}>{format(0)}</span>;
}

// Bagian yang muncul naik perlahan saat masuk layar.
export function FadeIn({ children, delay = 0, className = "" }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-40px" }}
      transition={{ duration: 0.4, delay, ease: "easeOut" }}
    >
      {children}
    </motion.div>
  );
}

// Isi bar progres yang tumbuh dari 0 ke persentase target.
export function Bar({ percent = 0, className = "", style }) {
  return (
    <motion.div
      className={className}
      style={style}
      initial={{ width: 0 }}
      animate={{ width: `${Math.min(100, Math.max(0, percent))}%` }}
      transition={{ duration: 0.8, ease: "easeOut" }}
    />
  );
}
