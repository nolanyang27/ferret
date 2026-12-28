import { useState } from 'react';
import type { AgentName } from './core-types';
import type { AskGate, LogLine, Tools } from './trust-types';
import { AGENT_NAME } from './view';

const AGENTS: AgentName[] = ['shopper', 'fixer', 'cashier', 'auditor'];
/** What a tool does, in words, and how to say that an agent asked for it. */
const TOOL_TEXT: Record<string, [string, string]> = {
  search: ['Hunt through thousands of orders', 'hunt through the orders'], try_plan: ['Try one order', 'try an order'], read_memory: ['Read the remembered tricks', 'read the remembered tricks'],
  read_leak: ['Read the leak', 'read the leak'], propose_rule: ['Suggest a rule', 'suggest a rule'], ring_up: ['Ring up normal orders', 'ring up normal orders'],
  prove: ['Try to prove the store safe', 'try to prove the store safe'],
  second_guess: ['Ask again about every rule left out', 'ask again about every rule left out'],
  long_game: ['Plan an eight-step theft', 'plan an eight-step theft'], smallest_set: ['Look for fewer rules', 'look for fewer rules'], install: ['Turn a rule on', 'turn a rule on'],
};
/** Nobody's tool. */
const INSTALL = 'install';
const plain = (tool: string): [string, string] => TOOL_TEXT[tool] ?? [tool.charAt(0).toUpperCase() + tool.slice(1).replace(/_/g, ' '), tool.replace(/_/g, ' ')];

interface Props { tools: Tools; ask?: AskGate; log?: LogLine[] }

/** Which agent may use which tool. Press a square and that agent really asks. */
export function Permissions({ tools, ask, log }: Props) {
  const [asked, setAsked] = useState<{ agent: AgentName; tool: string; allowed: boolean } | null>(null);
  const rows = [...new Set(AGENTS.flatMap((a) => tools[a])), INSTALL].filter((t, i, all) => all.indexOf(t) === i);
  const refused = log?.filter((l) => !l.allowed).length ?? 0;
  return (
    <div className="gate">
      <div>
        <h3>What each agent may touch</h3>
        <p>The code checks this at every call, whatever an agent says.{ask && ' Press a square and that agent will ask.'}</p>
        <p className="gate-says" role="status">{asked && <><b className={asked.allowed ? undefined : 'is-no'}>{asked.allowed ? 'Allowed.' : 'Refused.'}</b> The {AGENT_NAME[asked.agent]} asked to {plain(asked.tool)[1]}{asked.allowed ? ', and that is its job.' : '. The code said no, and nothing happened.'}</>}</p>
        {log && log.length > 0 && <p className="small">During the run itself the agents made {log.length.toLocaleString('en-US')} calls, and {refused === 0 ? 'none were' : refused === 1 ? 'one was' : `${refused} were`} refused.</p>}
      </div>
      <table>
        <thead><tr><td />{AGENTS.map((a) => <th key={a} scope="col">{AGENT_NAME[a]}</th>)}<th scope="col">You</th></tr></thead>
        <tbody>
          {rows.map((t) => (
            <tr key={t} className={t === INSTALL ? 'is-install' : undefined}>
              <th scope="row">{plain(t)[0]}</th>
              {AGENTS.map((a) => {
                const may = tools[a].includes(t);
                const now = asked?.agent === a && asked.tool === t;
                const mark = <>{may ? <Tick /> : now ? <Cross /> : <i className="hole" />}<span className="sr">{AGENT_NAME[a]}: {may ? 'may' : 'may not'} {plain(t)[1]}</span></>;
                return <td key={a} className={`${may ? 'may' : 'may-not'} ${now ? 'is-asked' : ''}`}>{ask ? <button type="button" onClick={() => setAsked({ agent: a, tool: t, allowed: ask(a, t).allowed })}>{mark}</button> : <span>{mark}</span>}</td>;
              })}
              <td className={t === INSTALL ? 'may is-you' : 'may-not'}><span>{t === INSTALL ? <><Tick /><span className="sr">Only you may turn a rule on</span></> : null}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const Tick = () => <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10.5l4 4 8-9" /></svg>;
const Cross = () => <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15" /></svg>;
