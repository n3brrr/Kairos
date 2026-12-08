# Glossary

The UI and the code use the same English term. The Spanish column only maps the owner's chat vocabulary to it. If a new concept appears, add it here before naming it in code.

| Term (UI and code) | Spanish (chat) | Meaning |
|---|---|---|
| Project (`Project`) | Proyecto | Highest-level container. States: active, queued, paused, archived. Has an **area** (Personal, Development…). |
| Project proposal (`ProjectProposal`) | Propuesta de proyecto | A request, made by the orchestrator, to open a project or change a project's status. It carries a summary and the files involved, changes nothing until the owner approves it, and the owner may reject it with a note. |
| Epic (`Epic`, kind of `Item`) | Épica | Groups tasks of the same goal inside a project. |
| Task (`Task`, kind of `Item`) | Tarea | Unit of work assignable to a human or an agent. |
| Subtask (`Subtask`, kind of `Item`) | Subtarea | Step of a task; not assigned separately. Statuses: todo, in progress, in review (pending approval), done, cancelled. Whoever carries the task moves it among the first three; only the owner approves, cancels or reopens it. |
| Task type (`TaskType`) | Tipo de tarea | Defines the required fields and the criteria template (bug, feature, chore…). |
| Status (`Status`) | Estado | Proposal, Backlog, Ready, In progress, In review, Done, Cancelled. |
| Blocked (`is_blocked`, derived) | Bloqueada | Has open dependencies. Not a stored status. |
| Transition (`Transition`) | Transición | A permitted status change, with who may perform it. |
| Gate (`Gate`) | Candado | Automatic condition that must hold for a transition. |
| Gate override (`GateOverride`) | Forzar candado | The owner skips a gate giving a reason; it is recorded in the history. |
| Acceptance criterion (`AcceptanceCriterion`) | Criterio de aceptación | Verifiable "done" condition. |
| Evidence (`Evidence`) | Evidencia | Proof attached to a criterion: text, link or command output. |
| Dependency (`Dependency`) | Dependencia | "This task blocks that one." No cycles. |
| Actor (`Actor`) | Actor | Who performs an action: human, agent, orchestrator or system. |
| Agent (`Agent`) | Agente | A Claude Code session with identity, specialty, scope and token. |
| Orchestrator (`Orchestrator`) | Orquestador | Agent with an extended role: assigns and triages, but does not approve. |
| Subagent (`Subagent`) | Subagente | An agent's helper inside its session, for large tasks. By default it shares its session's connection and is recorded only as attribution (`via`); with a token of its own (`token issue --via NAME`) the server knows it is a subagent. A subagent of the orchestrator is an agent for every write, so it can never run an orchestrator-only action; it reads what its session reads. |
| Proposal (status `proposed`) | Propuesta | A task created by an agent, waiting for triage. |
| Approval request (`ApprovalRequest`) | Solicitud de aprobación | A PR-like request with description and reason. The human decides it. |
| Access request (`AccessRequest`) | Solicitud de acceso | An agent asks for a profile (an **enrolment**, from a session with no token yet) or for more task types or projects. Nothing is granted until the owner approves it (ADR-0009). |
| Assignment (`Assignment`) | Asignación | Task ↔ agent relation. An agent has one in-progress task. |
| History (`events` log) | Historial | Immutable, append-only record of every change. |
| Event chain (`verify`) | Cadena de eventos | Each event stores the hash of the previous one, so an edited or removed event is detectable. `python -m kairos.features.history` recomputes it. |
| Single door | Puerta única | Every entry point goes through the same use cases with an `Actor`. |
| Review pass | Pasada | A round of improvement proposals; see `FEATURES.md`. |
| Dogfooding | Dogfooding | Kairos manages its own development. |
| Plan file (`PLAN.md`) | Archivo de plan | Work planned in text at the repo root. New entries enter Kairos as proposals; after that the board is the truth. |
| Builder (`builder`) | Constructor | The one agent profile that carries the tasks. |
| Runner | Runner | Host process that launches Claude Code agents (stage 4). |
| Decision (`Decision`: `Allowed` or `Rejected`) | Decisión | What a domain function returns: `Allowed` carries the new state and the events to record; `Rejected` carries a stable code and a message. No exceptions for expected rejections. |
| Rejection code (`RejectionCode`) | Código de rechazo | Stable reason why an action was refused (not permitted, invalid transition, queue full…). |
| Gate failure (`GateFailure`) | Fallo de candado | One gate that did not hold, with its `GateCode`. All failures are reported together. |
| Delivery request / cancellation request (`RequestKind`) | Solicitud de entrega / de cancelación | The two kinds of approval request: moving to `in_review` creates a delivery request; an agent asks to cancel with a cancellation request. |
| Event type (`EventType`) | Tipo de evento | Kind of fact recorded in the history (status changed, assigned, gate overridden, evidence attached…). |
