---
name: join-kairos
description: Ask Kairos for an agent profile from the terminal. Use when the owner asks this session to join Kairos, to register as an agent or orchestrator, or when a new agent needs access to the board.
---

# Join Kairos

The request grants nothing: the owner approves or rejects it in the app.

1. **Ask only for what is missing:** the agent id, whether it is the orchestrator, and the projects (may be none).
2. **Run** from the repo root:

   ```
   python tools/kairos_agent.py join ID [--orchestrator] [--types a,b] [--projects x,y]
   ```

3. **Tell the owner** the code it printed (the card in "Needs you" shows the same one), that the request expires in an hour, and that after approving it they start the agent with `python tools/kairos_agent.py start ID` in a terminal of their own.
4. **If it was refused,** report the message. Do not retry under another id.

Never read, print, copy or move the files under `~/.kairos/` (or `KAIROS_HOME`): they hold secrets. This session does not become the new agent.
