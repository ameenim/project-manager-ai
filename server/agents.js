'use strict';
// The agent registry. Phase 0: the helpers that already exist in the app (the Thinking Area assistant, document reading and
// writing, meetings, and the sync watcher) are listed as built in agents so they can be seen in one place. Built in agents are
// view only: they cannot be edited, paused or removed, here or through the API. The work itself still happens in the screens
// and servers that own it, so nothing about them changes. Each entry says what the agent does, where its results land, which
// screens it works in, and what it needs to run.

const err = (status, message) => Object.assign(new Error(message), { status, expose: true });

// key is stable, text lives in the screen's language files (public/app_agents.js) under ag_<key>_*
const BUILTIN = [
  { id: 'builtin:thinking', key: 'thinking', core: true, needs: ['claude'], mode: 'approve', link: '#/thinking', works_in: ['thinking', 'project'], output: 'action_cards' },
  { id: 'builtin:documents', key: 'documents', core: true, needs: ['claude'], mode: 'approve', link: '#/projects', works_in: ['documents', 'review', 'reports'], output: 'review' },
  { id: 'builtin:meetings', key: 'meetings', core: true, needs: ['claude'], mode: 'suggest', link: '#/projects', works_in: ['meetings', 'updates'], output: 'updates' },
  { id: 'builtin:watcher', key: 'watcher', core: true, needs: ['jira_or_outlook'], mode: 'suggest', link: '#/projects', works_in: ['updates', 'notifications'], output: 'updates' },
];

// whether the thing an agent needs is in place for this person right now
function ready(a, st) {
  if (a.needs.includes('claude') && !st.claude) return false;
  if (a.needs.includes('jira_or_outlook') && !(st.jira || st.outlook)) return false;
  return true;
}

function listFor(st) {
  return BUILTIN.map((a) => ({ id: a.id, key: a.key, core: true, builtin: true, view_only: true, mode: a.mode, link: a.link, works_in: a.works_in.slice(), output: a.output, needs: a.needs.slice(), ready: ready(a, st) }));
}

// Any change to an agent goes through here. Built in agents are refused with 403, an unknown id is a 404.
function assertChangeable(id) {
  if (BUILTIN.some((a) => a.id === id)) throw err(403, 'Built in agents are view only. They cannot be edited, paused or removed.');
  throw err(404, 'Agent not found');
}

module.exports = { BUILTIN, listFor, assertChangeable };
