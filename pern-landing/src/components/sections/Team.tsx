import { Mail, MessageCircle, Phone } from "lucide-react";
import { team, teamOwner, waLink } from "../../data/content";
import { GlassCard } from "../ui/GlassCard";
import { SectionHeader } from "../ui/SectionHeader";
import { SectionReveal } from "../ui/SectionReveal";
import { cn } from "../../utils/cn";

function contributionPct(role: string): number {
  const m = role.match(/(\d+)/);
  return m ? Math.max(0, Math.min(100, parseInt(m[1], 10))) : 0;
}

export function Team() {
  return (
    <section id="team" className="relative overflow-hidden">
      <div className="section-pad mx-auto max-w-7xl">
        <SectionReveal>
          <SectionHeader
            number="13"
            eyebrow="The people behind the project"
            title="The Team"
            description="Four builders, one platform — equal ownership from firmware to forecasting. Grade 11 · Class of 2026."
          />
        </SectionReveal>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
          {team.map((p, i) => {
            const pct = contributionPct(p.role);
            const telHref = `tel:${p.phone.replace(/[^+0-9]/g, "")}`;
            return (
              <SectionReveal key={p.email} delay={i * 0.08} className="h-full">
                <article
                  aria-label={p.name}
                  className={cn(
                    "group flex h-full flex-col overflow-hidden",
                    "transition-[border-color,transform,box-shadow] duration-300",
                    "motion-safe:hover:-translate-y-1"
                  )}
                >
                  <GlassCard glow className="flex h-full flex-col overflow-hidden p-0">
                    <div className="relative overflow-hidden">
                      <img
                        src={p.photo}
                        alt={p.name}
                        loading="lazy"
                        decoding="async"
                        className="aspect-[3/4] w-full object-cover object-top transition-transform duration-500 motion-safe:group-hover:scale-[1.04]"
                      />
                      <span
                        aria-hidden="true"
                        className="absolute end-3 top-3 rounded-md bg-black/45 px-1.5 py-0.5 font-mono text-[11px] tracking-widest text-white/80 backdrop-blur-sm"
                      >
                        {String(i + 1).padStart(2, "0")}
                      </span>
                    </div>
                    <div className="flex flex-1 flex-col p-5">
                      <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-pern-primary">
                        {p.role}
                      </div>
                      <h3 className="mt-1.5 text-balance text-lg font-bold leading-snug tracking-tight text-white">
                        {p.name}
                      </h3>
                      <div className="mt-3">
                        <div className="flex items-center justify-between text-[11px] text-slate-400">
                          <span>Contribution</span>
                          <span className="font-mono font-semibold text-slate-200">
                            {pct}%
                          </span>
                        </div>
                        <div
                          className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/[0.06]"
                          role="img"
                          aria-label={`${pct}% contribution`}
                        >
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-pern-primary to-pern-primary/60"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                      <div className="mt-auto pt-4">
                        <div className="border-t border-white/[0.06] pt-3.5">
                          <a
                            href={`mailto:${p.email}`}
                            title={p.email}
                            aria-label={`Email ${p.name}`}
                            className="flex min-w-0 items-center gap-2 rounded-lg text-xs font-medium text-slate-300 transition hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pern-primary"
                          >
                            <Mail
                              className="h-3.5 w-3.5 shrink-0 text-pern-primary"
                              aria-hidden="true"
                            />
                            <span dir="ltr" className="min-w-0 flex-1 truncate">
                              {p.email}
                            </span>
                          </a>
                          <div className="mt-2.5 flex gap-2">
                            <a
                              href={waLink(p.phone)}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`WhatsApp ${p.name}`}
                              title={`WhatsApp ${p.phone}`}
                              className="glass inline-flex h-11 min-w-11 items-center justify-center gap-2 rounded-full px-3.5 text-xs font-semibold text-slate-300 transition hover:border-teal-400/30 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pern-primary"
                            >
                              <MessageCircle
                                className="h-4 w-4 text-[#25d366]"
                                aria-hidden="true"
                              />
                              <span>WhatsApp</span>
                            </a>
                            <a
                              href={telHref}
                              aria-label={`Call ${p.name}`}
                              title={p.phone}
                              className="glass inline-flex h-11 min-w-11 items-center justify-center gap-2 rounded-full px-3.5 text-xs font-semibold text-slate-300 transition hover:border-teal-400/30 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pern-primary"
                            >
                              <Phone
                                className="h-4 w-4 text-sky-400"
                                aria-hidden="true"
                              />
                              <span>Call</span>
                            </a>
                          </div>
                        </div>
                      </div>
                    </div>
                  </GlassCard>
                </article>
              </SectionReveal>
            );
          })}
        </div>

        <p className="mx-auto mt-12 max-w-7xl text-center text-xs text-slate-500 sm:text-sm">
          Created &amp; Owned by {teamOwner} · STEM Gharbiya · All Rights
          Reserved © 2026
        </p>
      </div>
    </section>
  );
}
