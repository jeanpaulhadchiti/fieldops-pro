export function Brand({ compact = false }: { compact?: boolean }) {
  return <span className="brand"><img src="/favicon.svg" width="29" height="29" alt="" />
    {!compact && <span>FieldOps <b>Pro</b></span>}
  </span>
}
