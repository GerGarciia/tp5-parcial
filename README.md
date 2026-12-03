# Mostrador · Sistema SaaS de Gestión Comercial

Sistema comercial multi-tenant de punto de venta (mostrador): **facturación de ventas**, **control de existencias y movimientos de stock** y **cuenta corriente de clientes con recibos de pago**.

Cada comercio que se registra obtiene su **propio espacio privado e independiente** dentro de Turso (libSQL), con datos completamente aislados por negocio (`negocio_id`).

---

## Características principales

- **Aislamiento total por negocio (Multi-Tenant):** categorías, productos, movimientos de stock, clientes, facturas, recibos de pago, cuenta corriente y métricas del tablero están filtrados estrictamente por `negocio_id`.
- **Registro abierto con límite de 1 usuario por IP/dispositivo (`/registro`):** cualquier persona puede crear su propio negocio y usuario único desde la pantalla de registro, con control por IP en base de datos + cookie `httpOnly` + control local en navegador.
- **Sin datos ni usuarios precargados:** cada cuenta arranca 100% limpia y lista para cargar su catálogo y clientes reales.
- **Gestión exclusiva del propio usuario (`/perfil`):** la administración global de usuarios está deshabilitada; cada usuario solo puede editar su propio nombre, email, contraseña y los datos de su negocio (nombre, CUIT, dirección y teléfono que aparecen en el menú lateral y en los comprobantes impresos).
- **Stack:** Next.js 16 (App Router + Route Handlers + Server Actions), TypeScript, Tailwind CSS v4, shadcn/ui, Chart.js, Drizzle ORM, SQLite local / Turso (`libsql://`) y Zod.

---

## Puesta en marcha local

```bash
pnpm install
cp .env.example .env
pnpm run db:migrate
pnpm run dev
```

Luego abrí `http://localhost:3000/registro` para crear tu negocio y tu usuario.

Para ejecutar la batería de pruebas de aislamiento multi-tenant y límite por IP:

```bash
pnpm run db:probar
```

Para verificar invariantes de stock y saldos:

```bash
pnpm run db:verificar
```

---

## Variables de entorno (`.env.example`)

| Variable | Descripción | Desarrollo | Producción (Vercel + Turso) |
| :--- | :--- | :--- | :--- |
| `DATABASE_URL` / `TURSO_DATABASE_URL` | Dirección de la base SQLite o Turso | `file:./local.db` | `libsql://<base>-<usuario>.turso.io` |
| `DATABASE_AUTH_TOKEN` / `TURSO_AUTH_TOKEN` | Token de acceso a Turso | *(vacío)* | `eyJhbGciOi...` |
| `SESSION_SECRET` | Secreto que firma la cookie `httpOnly` | Cadena de 32+ caracteres | Cadena aleatoria en Vercel |
