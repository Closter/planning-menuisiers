import { describe, expect, it } from 'vitest'
import { HORAIRES_DEFAUT as H, calculerCreneau, heuresOuvrees, prochainInstantOuvre } from './temps'

const d = (s: string) => new Date(s)

describe('calculerCreneau', () => {
  it('4 h le matin', () => {
    const c = calculerCreneau(d('2027-01-04T08:00'), 4, H) // lundi
    expect(c.fin).toEqual(d('2027-01-04T12:00'))
  })
  it('saute la pause', () => {
    const c = calculerCreneau(d('2027-01-04T10:00'), 4, H)
    expect(c.fin).toEqual(d('2027-01-04T15:00'))
  })
  it('déborde sur le lendemain', () => {
    const c = calculerCreneau(d('2027-01-04T08:00'), 12, H)
    expect(c.fin).toEqual(d('2027-01-05T12:00'))
  })
  it('saute le week-end', () => {
    const c = calculerCreneau(d('2027-01-08T13:00'), 8, H) // vendredi
    expect(c.fin).toEqual(d('2027-01-11T12:00'))
  })
  it('recale un début hors horaires', () => {
    const c = calculerCreneau(d('2027-01-09T10:00'), 2, H) // samedi
    expect(c.debut).toEqual(d('2027-01-11T08:00'))
    expect(c.fin).toEqual(d('2027-01-11T10:00'))
  })
  it('début pendant la pause', () => {
    expect(prochainInstantOuvre(d('2027-01-04T12:30'), H)).toEqual(d('2027-01-04T13:00'))
  })
  it('heures ouvrées cohérentes', () => {
    const c = calculerCreneau(d('2027-01-06T15:00'), 21, H)
    expect(heuresOuvrees(c.debut, c.fin, H)).toBeCloseTo(21)
  })
})
