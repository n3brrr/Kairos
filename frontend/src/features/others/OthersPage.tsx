import { useState } from "react";
import { useAgents, useTokens } from "../../api/queries";
import { messages } from "../../messages";
import { Block } from "../dashboard/Block";
import { StaleBanner } from "../dashboard/StaleBanner";
import { PageHeader } from "../shell/PageHeader";
import { AgentTable } from "./AgentTable";
import { IssueTokenDialog } from "./IssueTokenDialog";
import { RegisterAgentDialog } from "./RegisterAgentDialog";
import { SecretPanel } from "./SecretPanel";
import { TokenTable } from "./TokenTable";
import "../dashboard/dashboard.css";
import "./others.css";

const { others: words } = messages;

export function OthersPage() {
  const agents = useAgents();
  const tokens = useTokens();
  const [registering, setRegistering] = useState(false);
  const [issuing, setIssuing] = useState(false);
  // The only copy of a secret in the page: dropped by Done, by leaving, by a new login.
  const [issued, setIssued] = useState<{ agent: string; secret: string } | null>(null);
  return (
    <>
      <PageHeader
        crumbs={[{ label: words.section }, { label: words.title }]}
        title={words.title}
        summary={words.summary}
      />
      <StaleBanner lists={[agents, tokens]} />
      <Block
        id="agents"
        title={words.agents}
        note={
          <button type="button" className="btn" onClick={() => setRegistering(true)}>
            {words.register}
          </button>
        }
        queries={[agents]}
      >
        {() =>
          agents.data?.length === 0 ? (
            <p className="muted">{words.noAgents}</p>
          ) : (
            <AgentTable agents={agents.data ?? []} />
          )
        }
      </Block>
      {issued && (
        <SecretPanel agent={issued.agent} secret={issued.secret} onDone={() => setIssued(null)} />
      )}
      <Block
        id="tokens"
        title={words.tokens}
        note={
          <button
            type="button"
            className="btn primary"
            disabled={issued !== null}
            onClick={() => setIssuing(true)}
          >
            {words.issue}
          </button>
        }
        queries={[tokens]}
      >
        {() =>
          tokens.data?.length === 0 ? (
            <p className="muted">{words.noTokens}</p>
          ) : (
            <TokenTable tokens={tokens.data ?? []} />
          )
        }
      </Block>
      {registering && <RegisterAgentDialog onClose={() => setRegistering(false)} />}
      {issuing && (
        <IssueTokenDialog
          onClose={() => setIssuing(false)}
          onIssued={(next) => {
            setIssuing(false);
            setIssued(next);
          }}
        />
      )}
    </>
  );
}
