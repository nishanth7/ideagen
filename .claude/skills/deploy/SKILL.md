---
name: deploy
description: Deploy ideagen to the VM (162.35.28.139, user kvm) after a change is merged to main, then verify it. Use when the user says a PR is merged, asks to deploy/ship/release to the server, or types /deploy. Never pushes to main itself.
---

# Deploy ideagen to the VM

The VM only ever runs `origin/main`. Feature branches are never deployed, and **we never push to `main`**: a change reaches the server by merging its pull request on GitHub, then running this skill.

## Connection (key only, never a password)

- SSH alias `ideagen-vm` → `kvm@162.35.28.139` with `~/.ssh/ideagen_vm` (configured in `~/.ssh/config`).
- App checkout on the VM: `~/ideagen/ideagen`. Node, npm and pm2 come from nvm (`~/.nvm`), so every remote command must load it.
- Always pass `-o BatchMode=yes` so SSH fails instead of prompting. If the key is rejected, **stop** and ask the user to fix key access; never use, request, or store a password.
- `sudo` on the VM needs a password: anything needing root (nginx, certificates) is the user's job. Point them to `docs/FACTORY_SETUP.md`.

## Steps

1. **Confirm what will ship.** Locally run `git fetch origin main` and show `git log --oneline -5 origin/main`. Compare with what the VM runs:

   ```bash
   ssh -o BatchMode=yes ideagen-vm 'cd ~/ideagen/ideagen && git log --oneline -1'
   ```

   If they match and the user didn't ask for a forced redeploy, say there is nothing new and stop.
   If the user expected a change that is not on `origin/main`, tell them the PR is not merged yet; do not deploy.

2. **Deploy** (pulls `origin/main`, installs, builds the frontend, restarts PM2; starts the factory processes only if `FACTORY_DOMAIN` is set in the VM's `backend/.env`). Run it in the background; it takes a few minutes:

   ```bash
   ssh -o BatchMode=yes ideagen-vm 'export NVM_DIR="$HOME/.nvm"; . "$NVM_DIR/nvm.sh"; cd ~/ideagen/ideagen && bash deploy/deploy.sh' 2>&1 | tail -60
   ```

3. **Verify** — all must pass before reporting success:

   ```bash
   ssh -o BatchMode=yes ideagen-vm 'export NVM_DIR="$HOME/.nvm"; . "$NVM_DIR/nvm.sh"; cd ~/ideagen/ideagen && git log --oneline -1 && pm2 jlist | node -e "let s=\"\";process.stdin.on(\"data\",d=>s+=d).on(\"end\",()=>{for(const p of JSON.parse(s))console.log(p.name,p.pm2_env.status,\"restarts=\"+p.pm2_env.restart_time)})" && curl -fsS http://127.0.0.1:5000/api/health'
   ```
   - VM commit equals `origin/main`.
   - `painpoint-backend` is `online` and its restart count is not climbing (run the check twice, ~10s apart).
   - `/api/health` returns `"status":"ok"` with `mongoState` `connected`.
   - If `factory-public` is running: `curl -fsS http://127.0.0.1:5100/healthz` returns ok.

4. **On failure:** show the last lines of `pm2 logs <app> --lines 40 --nostream` (they must not contain secrets; redact anything that looks like a key or an email). Do not retry blindly, do not edit files on the VM, and do not run `git reset` or force anything there beyond what `deploy.sh` does. Report what failed and propose a fix as a normal branch + PR.

5. **Report** the deployed commit, process states and health result in two or three lines.

## Never

- Push to `main`, force-push, or deploy a feature branch.
- Use or store the VM password, or edit `~/.ssh` beyond the existing alias.
- Read or print the VM's `backend/.env`.
