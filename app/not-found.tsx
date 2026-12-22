import Link from "next/link";
export default function NotFound() {
  return <main className="page"><h1>There’s nothing at this address</h1><p style={{ marginTop: 12 }}>The link may be old or mistyped. <Link href="/">Go to Saboot</Link></p></main>;
}
