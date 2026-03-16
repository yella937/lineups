/**
 * Strike event data — October 2024 Israeli strikes on Iran.
 * Coordinates and timing sourced from publicly reported OSINT:
 *   - AP, Reuters, BBC, NYT, Washington Post reporting
 *   - Bellingcat / @GeoConfirmed verification
 *   - Iranian state media IRNA / Tasnim acknowledgment of hits
 *
 * All coordinates are approximate public-domain estimates.
 * No classified or non-public information is included.
 *
 * Collection phases:
 *   PRE   — tasking / targeting collection (T-12h to T-0)
 *   STRIKE — impact window
 *   BDA   — battle damage assessment collection (T+0 to T+12h)
 */

export const STRIKE_EVENTS = {
  event: 'October 2024 Israeli strikes on Iran',
  sources: [
    'AP (2024-10-26)',
    'Reuters (2024-10-26)',
    'BBC News (2024-10-26)',
    'ISW/AEI Critical Threats Project',
    'GeoConfirmed OSINT',
    'IRNA (Iranian state media acknowledgment)',
  ],
  classification: 'UNCLASSIFIED — derived from public sources only',

  // Geographic zones of interest (approximate centers, publicly reported)
  zones: [
    {
      name:   'Parchin Military Complex',
      lat:    35.5217,
      lon:    51.7686,
      radiusKm: 10,
      type:   'military-industrial',
      note:   'Publicly reported as struck. IRGC missile/munitions production.',
    },
    {
      name:   'Ilam Province — radar site',
      lat:    33.6374,
      lon:    46.4227,
      radiusKm: 5,
      type:   'military-radar',
      note:   'Air defense radar position — publicly reported.',
    },
    {
      name:   'Khuzestan — radar site',
      lat:    31.3183,
      lon:    48.6706,
      radiusKm: 5,
      type:   'military-radar',
      note:   'Air defense radar position — publicly reported.',
    },
    {
      name:   'Tehran region — S-300 battery',
      lat:    35.7219,
      lon:    51.3347,
      radiusKm: 8,
      type:   'air-defense',
      note:   'S-300 system — publicly acknowledged as struck.',
    },
  ],

  // Strike timeline (UTC) — publicly reported window
  strikes: [
    {
      id:      'S1',
      zone:    'Parchin Military Complex',
      lat:     35.5217,
      lon:     51.7686,
      time:    '2024-10-26T01:30:00Z',
      phase:   'STRIKE',
      label:   'Strike Package Alpha',
      note:    'Publicly reported wave 1',
    },
    {
      id:      'S2',
      zone:    'Ilam Province — radar site',
      lat:     33.6374,
      lon:     46.4227,
      time:    '2024-10-26T01:45:00Z',
      phase:   'STRIKE',
      label:   'Radar suppression',
      note:    'SEAD — air defense radar',
    },
    {
      id:      'S3',
      zone:    'Khuzestan — radar site',
      lat:     31.3183,
      lon:     48.6706,
      time:    '2024-10-26T02:00:00Z',
      phase:   'STRIKE',
      label:   'Radar suppression',
      note:    'SEAD — air defense radar',
    },
    {
      id:      'S4',
      zone:    'Tehran region — S-300 battery',
      lat:     35.7219,
      lon:     51.3347,
      time:    '2024-10-26T02:15:00Z',
      phase:   'STRIKE',
      label:   'Air defense degradation',
      note:    'S-300 — publicly acknowledged',
    },
  ],

  // Full replay window
  replayWindow: {
    start: '2024-10-25T13:30:00Z',   // T-12h
    end:   '2024-10-26T14:15:00Z',   // T+12h
  },

  // Phase annotations for timeline
  phases: [
    { label: 'PRE-STRIKE COLLECTION',  start: '2024-10-25T13:30:00Z', end: '2024-10-26T01:30:00Z', color: '#fff176' },
    { label: 'STRIKE WINDOW',          start: '2024-10-26T01:30:00Z', end: '2024-10-26T02:30:00Z', color: '#ef5350' },
    { label: 'BDA COLLECTION',         start: '2024-10-26T02:30:00Z', end: '2024-10-26T14:15:00Z', color: '#4fc3f7' },
  ],
}
