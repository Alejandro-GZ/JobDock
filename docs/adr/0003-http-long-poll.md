# ADR 0003: One-port HTTPS protocol

Status: accepted.

The browser, Python SDK, and agents use the same versioned HTTPS API. Agent orders use bounded long polling; logs, telemetry, and outputs use acknowledged uploads; browser updates use SSE. This keeps firewalls and reverse proxies simple while preserving resumability and backpressure.

## Asynchronous delivery

Neither side waits for the other. No message broker is involved: a second service
to run and back up would add little for the number of nodes JobDock manages.

- **Orders.** Committing an assignment, a stop or a checkpoint request wakes the
  waiting long poll of that node at once, and a new job or freed resources wake
  the scheduler. The wake-up is only a hint inside the server process; both also
  look at the database every five seconds. The poll names the assignments the
  agent is already preparing (`preparing`), so a long image download does not hold
  back the next job.
- **Events.** The agent writes each lifecycle event to its assignment journal and
  delivers it in the background, in order, with waits of 1 to 30 seconds between
  attempts. The container and the journal entry are only given up once the server
  has the final event, however long that takes.
- **Logs and results.** Container output goes to local files first; a separate
  uploader follows them. Uploads continue from the offset the server reports, so
  a lost reply or a restarted agent neither repeats nor drops output.
- **Late reports.** `X-JobDock-Report-Age-Ms` says how long ago the reported thing
  happened. An age does not depend on the clocks of both machines agreeing.
- **Final answers.** Only client errors carrying a JobDock error code end the
  retries. A proxy's error page counts as an outage. `stale_attempt`, `forbidden`
  and `not_found` mean that the attempt is no longer wanted, and stop it.

Old agents work with new servers and the other way round.
