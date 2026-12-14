'use client';

import { useState } from 'react';
import { useStore } from '@/components/studio/lib/store';
import { currentUser, organizationTemplates } from '@/components/studio/lib/workspace-data';
import { Banner, PageHeader, SectionTitle } from '../ui';
import { SoundSettings } from '../sound-settings';

const tabs = ['Organization', 'Members', 'Integrations'] as const;

export function SettingsView({ onTour }: { onTour: () => void }) {
  const { canAdminister, organizations, organization, setActiveOrganization, createOrganization, notify } = useStore();
  const [tab, setTab] = useState(0);
  const [name, setName] = useState('');
  const [template, setTemplate] = useState('Examtice');
  const [error, setError] = useState('');
  const [showInvite, setShowInvite] = useState(false);

  const preferences = <section className="card stack">
    <SectionTitle>Preferences</SectionTitle>
    <p>Use the sun or moon in the top bar to change appearance. Your choice is saved on this device.</p>
    <div className="button-row">
      <md-filled-tonal-button onclick={onTour}>Replay guided tour</md-filled-tonal-button>
      <md-outlined-button href="/reset-password">Reset password</md-outlined-button>
    </div>
    <p>Press Ctrl + K or ⌘ + K to find tasks, tools and workspaces.</p>
  </section>;
  if (!canAdminister) {
    return (
      <div className="stack">
        <PageHeader title="Settings" subtitle="Manage your account and workspace experience." />
        {preferences}
        <SoundSettings />
      </div>
    );
  }

  function create() {
    const clean = name.trim();
    if (!clean) {
      setError('Enter a name for the organization, for example "Examtice".');
      return;
    }
    if (organizations.some((item) => item.name.toLowerCase() === clean.toLowerCase())) {
      setError('An organization with that name already exists. Choose a different name.');
      return;
    }
    createOrganization(clean, template);
    setName('');
    setError('');
    notify(clean + ' created. It starts with an empty task board.');
  }

  const members = [
    { name: currentUser.name, role: 'Admin', initials: currentUser.initials },
    ...(organization.id === 'demo' ? [{ name: 'Team member', role: 'Supervisor', initials: 'TM' }, { name: 'Team member', role: 'Contributor', initials: 'TM' }] : []),
  ];

  return (
    <div className="stack">
      <PageHeader title="Settings" subtitle="Manage your account and workspace experience." />
      {preferences}
      <SoundSettings />
      <Banner>Sample organizations and members only. Use Administration for live permissions.</Banner>
      <md-tabs active-tab-index={tab} onchange={(event: Event) => setTab((event.target as HTMLElement & { activeTabIndex: number }).activeTabIndex)} aria-label="Administration sections">
        {tabs.map((item) => (
          <md-primary-tab key={item}>{item}</md-primary-tab>
        ))}
      </md-tabs>

      <div role="tabpanel" aria-label={tabs[tab]} className="stack">
        {tab === 0 && (
          <>
            {organizations.length > 1 && (
              <md-outlined-select label="Active organization" value={organization.id} onchange={(event: Event) => setActiveOrganization((event.target as HTMLSelectElement).value)}>
                {organizations.map((item) => (
                  <md-select-option key={item.id} value={item.id} selected={item.id === organization.id}>
                    <div slot="headline">{item.name}</div>
                  </md-select-option>
                ))}
              </md-outlined-select>
            )}
            <section className="card form-stack" aria-labelledby="new-org">
              <SectionTitle><span id="new-org">New organization</span></SectionTitle>
              <md-outlined-text-field
                label="Organization name"
                required
                maxlength={100}
                value={name}
                error={!!error}
                error-text={error}
                oninput={(event: Event) => {
                  setName((event.target as HTMLInputElement).value);
                  if (error) setError('');
                }}
              />
              <p className="md-typescale-label-large">Start from a template</p>
              <ul className="template-grid" role="radiogroup" aria-label="Organization template">
                {organizationTemplates.map((item) => (
                  <li key={item.name}>
                    <button type="button" role="radio" aria-checked={template === item.name} className={'template-card' + (template === item.name ? ' is-selected' : '')} onClick={() => setTemplate(item.name)}>
                      <md-ripple />
                      <md-focus-ring />
                      <md-icon aria-hidden="true">{template === item.name ? 'check_circle' : item.icon}</md-icon>
                      <span className="md-typescale-title-small">{item.name}</span>
                      <span className="md-typescale-body-small muted">7 workspaces</span>
                    </button>
                  </li>
                ))}
              </ul>
              <div className="button-row end">
                <md-filled-button onclick={create}>Create organization</md-filled-button>
              </div>
            </section>
          </>
        )}

        {tab === 1 && (
          <section className="card" aria-labelledby="members-h">
            <SectionTitle action={<md-outlined-button onclick={() => setShowInvite(!showInvite)}><md-icon slot="icon">person_add</md-icon>Invite</md-outlined-button>}>
              <span id="members-h">Members of {organization.name}</span>
            </SectionTitle>
            {showInvite && <Banner>Email invitations need a connected authentication service. They will be enabled when one is set up.</Banner>}
            <ul className="activity">
              {members.map((member, index) => (
                <li key={member.role + index}>
                  <span className="initials" aria-hidden="true">{member.initials}</span>
                  <span>
                    <span className="md-typescale-body-large">{member.name}</span>
                    <span className="md-typescale-body-small muted block">{organization.name}</span>
                  </span>
                  <span className="md-typescale-label-medium activity-status">{member.role}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {tab === 2 && (
          <section className="card" aria-labelledby="integrations-h">
            <SectionTitle><span id="integrations-h">Connected services</span></SectionTitle>
            <p className="md-typescale-body-medium muted">Only actions an administrator permits can be run by NEXOpsFlow. Connections below are planned and not active.</p>
            <ul className="activity">
              {[
                ['database', 'Supabase', 'Database, sign-in and file storage'],
                ['search', 'Google Search Console', 'Search queries and page performance'],
                ['monitoring', 'Google Analytics 4', 'Visits and conversions'],
              ].map(([icon, title, text]) => (
                <li key={title}>
                  <md-icon aria-hidden="true">{icon}</md-icon>
                  <span>
                    <span className="md-typescale-body-large">{title}</span>
                    <span className="md-typescale-body-small muted block">{text}</span>
                  </span>
                  <span className="md-typescale-label-medium activity-status">Not connected</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
