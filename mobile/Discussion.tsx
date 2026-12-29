import type { ReactNode } from 'react'

export function Accounts({ children }: { children: ReactNode }) {
  return children
}

export function Discussion(_props: { play: string; shareHash?: string }) {
  return <section className="card thread">
    <h2>Discussion</h2>
    <p className="muted">Comments and likes are read-only in this showcase.</p>
  </section>
}
