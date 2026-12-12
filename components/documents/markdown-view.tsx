import { Fragment } from "react";
import { parseMarkdown, type InlineRun } from "@/lib/export/markdown-ast";
import { cn } from "@/lib/utils";

/**
 * Mostra a ata (Markdown) como documento, sem gerar HTML a partir do texto:
 * usa o mesmo leitor dos exportadores PDF/DOCX, então o que se vê é o que se
 * exporta, e nada que alguém digite vira código na página.
 */
function Runs({ runs }: { runs: InlineRun[] }) {
  return (
    <>
      {runs.map((r, i) => {
        let node: React.ReactNode = r.text.split("\n").map((line, k, arr) => (
          <Fragment key={k}>
            {line}
            {k < arr.length - 1 ? <br /> : null}
          </Fragment>
        ));
        if (r.code) node = <code className="bg-muted rounded px-1 py-0.5 text-[0.9em]">{node}</code>;
        if (r.bold) node = <strong className="font-semibold">{node}</strong>;
        if (r.italic) node = <em>{node}</em>;
        if (r.strike) node = <s>{node}</s>;
        return <Fragment key={i}>{node}</Fragment>;
      })}
    </>
  );
}

export function MarkdownView({ markdown, className }: { markdown: string; className?: string }) {
  const blocks = parseMarkdown(markdown);
  return (
    <div className={cn("text-[15px] leading-relaxed", className)}>
      {blocks.map((b, i) => {
        switch (b.type) {
          case "heading": {
            const cls =
              b.level === 1
                ? "text-primary border-primary/70 mb-4 border-b-2 pb-2 text-xl font-semibold tracking-tight md:text-2xl dark:text-accent dark:border-accent/50"
                : b.level === 2
                  ? "text-primary mt-6 mb-2 text-lg font-semibold dark:text-accent"
                  : "mt-4 mb-1.5 font-semibold";
            const Tag = (`h${Math.min(b.level + 1, 6)}`) as "h2";
            return (
              <Tag key={i} className={cls}>
                <Runs runs={b.runs} />
              </Tag>
            );
          }
          case "paragraph":
            return (
              <p key={i} className="my-2">
                <Runs runs={b.runs} />
              </p>
            );
          case "blockquote":
            return (
              <blockquote key={i} className="border-warning bg-warning/10 my-3 rounded-r-xl border-l-4 px-4 py-2.5 text-sm">
                <Runs runs={b.runs} />
              </blockquote>
            );
          case "list": {
            const L = b.ordered ? "ol" : "ul";
            return (
              <L key={i} start={b.start} className={cn("my-2 space-y-1 pl-6", b.ordered ? "list-decimal" : "list-disc")}>
                {b.items.map((it, k) => (
                  <li key={k}>
                    <Runs runs={it.runs} />
                    {it.children.length ? (
                      <ul className="mt-1 list-[circle] space-y-1 pl-5">
                        {it.children.map((c, j) => (
                          <li key={j}>
                            <Runs runs={c} />
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                ))}
              </L>
            );
          }
          case "table":
            return (
              <div key={i} className="my-3 overflow-x-auto rounded-xl border">
                <table className="w-full text-left text-sm">
                  <thead className="bg-muted/70">
                    <tr>
                      {b.header.map((h, k) => (
                        <th key={k} scope="col" className="px-3 py-2 font-semibold">
                          <Runs runs={h} />
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {b.rows.map((row, r) => (
                      <tr key={r} className="border-t">
                        {row.map((c, k) => (
                          <td key={k} className="px-3 py-2 align-top">
                            <Runs runs={c} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          case "code":
            return (
              <pre key={i} className="bg-muted my-3 overflow-x-auto rounded-xl p-3 text-sm">
                {b.text}
              </pre>
            );
          case "hr":
            return <hr key={i} className="my-5" />;
          case "signatures":
            return (
              <div key={i} className="my-4 grid gap-8 pt-6 sm:grid-cols-2">
                {b.items.map((s, k) => (
                  <div key={k} className="text-center text-sm">
                    <div className="border-foreground/60 mx-auto mb-1.5 w-full max-w-64 border-t" />
                    <p className="font-medium">{s.name || " "}</p>
                    {s.details.map((d, j) => (
                      <p key={j} className="text-muted-foreground">
                        {d}
                      </p>
                    ))}
                  </div>
                ))}
              </div>
            );
        }
      })}
    </div>
  );
}
