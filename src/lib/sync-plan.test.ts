import { eachIsolated, planKeycloakUsers, planNetbox } from './sync-plan'

const protectedAccounts = new Set(['root', 'ansible'])

describe('Keycloak user sync', () => {
  const remote = [
    { id: '1', username: 'alice', enabled: true, email: 'alice@example.com' },
    { id: '2', username: 'first.last', enabled: true },
    { id: '3', username: 'Alice', enabled: true },
    { id: '4', username: 'root', enabled: true },
    { id: '5', username: 'alice', enabled: true },
  ]

  it('warns on odd usernames and still imports the valid user', () => {
    const plan = planKeycloakUsers({ remote, existing: [], protectedAccounts })
    const alice = plan.upserts.find((user) => user.keycloakSub === '1')
    expect(alice?.unixUsername).toBe('alice')
    expect(alice?.setUnix).toBe(true)
    const reasons = plan.warnings.map((warning) => `${warning.username}:${warning.reason}`).join('\n')
    expect(reasons).toMatch(/first\.last/)
    expect(reasons).toMatch(/not a valid linux/)
    expect(reasons).toMatch(/Alice/)
    expect(reasons).toMatch(/root/)
    expect(reasons).toMatch(/already used/)
    expect(plan.upserts.find((user) => user.keycloakSub === '2')?.unixUsername).toBeNull()
    expect(plan.stats.created).toBe(5)
  })

  it('does not overwrite an admin-set unix username', () => {
    const plan = planKeycloakUsers({
      remote: [{ id: '1', username: 'alice', enabled: false }],
      existing: [{ id: 'local', keycloakSub: '1', username: 'old', unixUsername: 'custom', source: 'KEYCLOAK' }],
      protectedAccounts,
    })
    expect(plan.upserts[0].setUnix).toBe(false)
    expect(plan.upserts[0].unixUsername).toBe('custom')
    expect(plan.upserts[0].enabled).toBe(false)
  })

  it('does not disable everyone when Keycloak returns nothing', () => {
    const plan = planKeycloakUsers({
      remote: [],
      existing: [{ id: 'local', keycloakSub: '1', username: 'alice', unixUsername: 'alice', source: 'KEYCLOAK' }],
      protectedAccounts,
    })
    expect(plan.disableIds).toEqual([])
    expect(plan.warnings[0].reason).toMatch(/refusing to disable/)
  })

  it('isolates a failing record', async () => {
    const applied: string[] = []
    const warnings = await eachIsolated(
      [{ username: 'ok' }, { username: 'bad' }, { username: 'later' }],
      async (item) => {
        if (item.username === 'bad') throw new Error('duplicate')
        applied.push(item.username)
      },
    )
    expect(applied).toEqual(['ok', 'later'])
    expect(warnings).toEqual([{ username: 'bad', reason: 'duplicate' }])
  })
})

describe('NetBox sync', () => {
  it('does not disable imported servers when the result is empty', () => {
    const plan = planNetbox({
      remote: [],
      existing: [{ id: 's1', name: 'web01', netboxId: 'dcim:1', source: 'NETBOX' }],
    })
    expect(plan.disableIds).toEqual([])
    expect(plan.warnings[0].reason).toMatch(/refusing to disable/)
  })
})
