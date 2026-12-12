import { useEffect, useRef, useState } from 'react'

// Autocomplétion via l'API Adresse (Base Adresse Nationale, gratuite, sans clé)
export interface AdresseChoisie {
  adresse: string
  code_postal: string
  ville: string
  latitude: number
  longitude: number
}

interface Suggestion {
  label: string
  name: string
  postcode: string
  city: string
  x: number
  y: number
}

export default function AdresseInput({
  valeur,
  onTexte,
  onChoix,
}: {
  valeur: string
  onTexte: (t: string) => void
  onChoix: (a: AdresseChoisie) => void
}) {
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const [ouvert, setOuvert] = useState(false)
  const minuterie = useRef<number | undefined>(undefined)

  useEffect(() => {
    window.clearTimeout(minuterie.current)
    if (!ouvert || valeur.trim().length < 4) {
      setSuggestions([])
      return
    }
    minuterie.current = window.setTimeout(async () => {
      try {
        const r = await fetch(
          `https://api-adresse.data.gouv.fr/search/?limit=5&q=${encodeURIComponent(valeur)}`,
        )
        const j = await r.json()
        setSuggestions(
          (j.features ?? []).map((f: { properties: Suggestion; geometry: { coordinates: [number, number] } }) => ({
            ...f.properties,
            x: f.geometry.coordinates[0],
            y: f.geometry.coordinates[1],
          })),
        )
      } catch {
        setSuggestions([])
      }
    }, 300)
  }, [valeur, ouvert])

  return (
    <div className="autocomplete">
      <input
        value={valeur}
        placeholder="N°, rue, ville…"
        onChange={(e) => {
          onTexte(e.target.value)
          setOuvert(true)
        }}
        onBlur={() => setTimeout(() => setOuvert(false), 200)}
      />
      {ouvert && suggestions.length > 0 && (
        <ul>
          {suggestions.map((s) => (
            <li
              key={s.label}
              onMouseDown={() => {
                onChoix({ adresse: s.name, code_postal: s.postcode, ville: s.city, latitude: s.y, longitude: s.x })
                setOuvert(false)
              }}
            >
              {s.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
