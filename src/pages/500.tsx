export default function Custom500() {
  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: '100vh',
      background: 'linear-gradient(135deg, #1e1e1e, #2c2c2c)',
      color: '#fff',
      fontFamily: 'Inter, sans-serif',
    }}>
      <h1 style={{ fontSize: '3rem', margin: 0 }}>500 – Server Error</h1>
      <p style={{ marginTop: '1rem', fontSize: '1.2rem' }}>
        Oops! Something went wrong. Please try again later.
      </p>
    </div>
  );
}
