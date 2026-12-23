import Link from "next/link";
import styles from "./campus-wordmark.module.css";

export function CampusWordmark({ className = "", compact = false, href, light = true, label = "Tutoring Academy" }: { className?: string; compact?: boolean; href?: string; light?: boolean; label?: string }) {
  const classes = `${styles.wordmark} ${className}`;
  const mark = <span className={classes} data-compact={compact || undefined} data-light={light || undefined} aria-label={label} role="img">
    <span>Tutoring</span>{" "}<span className={styles.academy}>Academy</span>
  </span>;
  return href ? <Link href={href} className={styles.link} aria-label={label}>{mark}</Link> : mark;
}
