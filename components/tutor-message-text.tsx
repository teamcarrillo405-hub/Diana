import { Fragment } from "react";
import katex from "katex";

function inline(text:string) {
  return text.split(/(\$[^$\n]+\$|`[^`\n]+`)/gu).map((part,index)=>{
    if(part.startsWith("$")&&part.endsWith("$")) {
      try { return <span key={index} dangerouslySetInnerHTML={{__html:katex.renderToString(part.slice(1,-1),{trust:false,throwOnError:false,output:"htmlAndMathml"})}}/>; } catch { return <Fragment key={index}>{part}</Fragment>; }
    }
    if(part.startsWith(String.fromCharCode(96))&&part.endsWith(String.fromCharCode(96))) return <code key={index}>{part.slice(1,-1)}</code>;
    return <Fragment key={index}>{part}</Fragment>;
  });
}

export function TutorMessageText({text}:{text:string}) {
  const sections=text.split(/(```[^\n]*\n[\s\S]*?```)/gu);
  return <div className="sd-tutor-prose">{sections.map((section,index)=>{
    if(section.startsWith(String.fromCharCode(96).repeat(3))) {
      const lines=section.split("\n");const label=lines.shift()?.slice(3).trim()||"Code example";
      return <pre key={index} aria-label={label}><code>{lines.join("\n").replace(/```$/u,"")}</code></pre>;
    }
    return section.split(/\n\s*\n/gu).filter(Boolean).map((paragraph,j)=>{
      const lines=paragraph.split("\n");const key=String(index)+":"+j;
      if(lines.every(line=>/^\s*[-*]\s+/u.test(line))) return <ul key={key}>{lines.map((line,k)=><li key={k}>{inline(line.replace(/^\s*[-*]\s+/u,""))}</li>)}</ul>;
      if(lines.every(line=>/^\s*\d+[.)]\s+/u.test(line))) return <ol key={key}>{lines.map((line,k)=><li key={k}>{inline(line.replace(/^\s*\d+[.)]\s+/u,""))}</li>)}</ol>;
      if(/^#{1,3}\s/u.test(paragraph)) return <h4 key={key}>{inline(paragraph.replace(/^#{1,3}\s+/u,""))}</h4>;
      return <p key={key}>{inline(paragraph)}</p>;
    });
  })}</div>;
}
