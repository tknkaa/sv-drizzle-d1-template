# SvelteKit + Drizzle + D1 + Better Auth Template

A production-ready SvelteKit template with Cloudflare D1 database, Drizzle ORM, and Better Auth integration.

## Features

- ⚡ **SvelteKit** - Fast, modern web framework
- 🎨 **TailwindCSS** - Utility-first CSS framework
- 🗄️ **Cloudflare D1** - Serverless SQL database
- 🔧 **Drizzle ORM** - TypeScript ORM with local & remote configs
- 🔐 **Better Auth** - Secure authentication with email/password demo
- 🚀 **Cloudflare Workers** - Serverless deployment target

## Quick Start (One Command)

```sh
bun x sv@0.13.1 create --template minimal --types ts --add prettier tailwindcss="plugins:none" sveltekit-adapter="adapter:cloudflare+cfTarget:workers" drizzle="database:d1" better-auth="demo:password" --install bun my-app
```

Then follow the [Setup Steps](#setup-steps) below.

## Setup Steps (Reproducible)

### Step 1: Create the Project

Run the Svelte CLI to create a new project:

```sh
bun x sv@0.13.1 create --template minimal --types ts --add prettier tailwindcss="plugins:none" sveltekit-adapter="adapter:cloudflare+cfTarget:workers" drizzle="database:d1" better-auth="demo:password" --install bun my-app
```

Or interactively:

```sh
bunx sv create
```

Select the following options:

- Template: **SvelteKit minimal**
- TypeScript: **Yes, using TypeScript syntax**
- Add-ons: **prettier, tailwindcss, sveltekit-adapter, drizzle, better-auth**
- TailwindCSS plugins: **none**
- SvelteKit adapter: **cloudflare**
- Cloudflare target: **Workers**
- Drizzle database: **Cloudflare D1**
- Better Auth demo: **Email & Password**
- Package manager: **bun**

### Step 2: Navigate to Project

```sh
cd my-app
```

### Step 3: Set Up Environment Variables

Copy the example environment file:

```sh
cp .env.example .env
```

Edit `.env` and add your Cloudflare credentials:

```env
# Cloudflare D1
CLOUDFLARE_ACCOUNT_ID="your-account-id"
CLOUDFLARE_DATABASE_ID="your-database-id"  # Will get this in Step 4
CLOUDFLARE_D1_TOKEN="your-api-token"

ORIGIN="http://localhost:5173"

# Better Auth
BETTER_AUTH_SECRET="your-32-character-secret-here"
```

**Getting Cloudflare Credentials:**

1. **Account ID**: Go to [Cloudflare Dashboard](https://dash.cloudflare.com) → Your domain → Overview → Right sidebar (Account ID)
2. **API Token**: Dashboard → My Profile → API Tokens → Create Token → Use "Edit Cloudflare Workers" template or create custom token with D1 permissions
3. **Database ID**: Will be generated in Step 4

**Generating Auth Secret:**

```sh
# Generate a secure random secret
openssl rand -base64 32
```

### Step 4: Create Cloudflare D1 Database

Create a D1 database instance:

```sh
bun run wrangler d1 create my-database
```

When prompted:

- "Would you like Wrangler to add it on your behalf?" → **yes**
- "What binding name would you like to use?" → **DB**
- "For local dev, do you want to connect to the remote resource instead of a local resource?" → **no**

This will:

1. Create a remote D1 database on Cloudflare
2. Output the `database_id` (copy this to your `.env` as `CLOUDFLARE_DATABASE_ID`)
3. Automatically update `wrangler.jsonc` with the database binding

Your `wrangler.jsonc` should now contain:

```jsonc
{
	"d1_databases": [
		{
			"binding": "DB",
			"database_name": "my-database",
			"database_id": "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
		}
	]
}
```

### Step 5: Set Up Database Configurations

The default setup uses a single remote configuration. For optimal local development, you need separate local and remote configs.

**5.1. Create the local database path finder script:**

Create `scripts/find-local-d1.ts`:

```typescript
#!/usr/bin/env bun
import { readdirSync, statSync } from 'fs';
import { join } from 'path';

const D1_DIR = '.wrangler/state/v3/d1/miniflare-D1DatabaseObject';

function findLocalD1Database(): string | null {
	try {
		const files = readdirSync(D1_DIR)
			.filter((file) => file.endsWith('.sqlite') && file !== 'metadata.sqlite')
			.map((file) => ({
				name: file,
				path: join(D1_DIR, file),
				time: statSync(join(D1_DIR, file)).mtime.getTime()
			}))
			.sort((a, b) => b.time - a.time);

		if (files.length === 0) {
			console.error('❌ No local D1 database found.');
			console.error('💡 Try running your dev server first: bun run dev');
			return null;
		}

		if (files.length > 1) {
			console.warn('⚠️  Multiple D1 database files found. Using the most recent one.');
		}

		return files[0].path;
	} catch (error) {
		console.error('❌ Error finding local D1 database:', error);
		console.error('💡 Make sure .wrangler directory exists. Try running: bun run dev');
		return null;
	}
}

const dbPath = findLocalD1Database();

if (dbPath) {
	console.log(dbPath);
	process.exit(0);
} else {
	process.exit(1);
}
```

**5.2. Create local Drizzle config:**

Rename `drizzle.config.ts` to `drizzle.config.local.ts` and replace its contents:

```typescript
import { defineConfig } from 'drizzle-kit';
import { execSync } from 'child_process';

function getLocalD1Path(): string {
	try {
		const path = execSync('bun scripts/find-local-d1.ts', { encoding: 'utf-8' }).trim();
		return path;
	} catch (error) {
		console.error('Failed to find local D1 database.');
		console.error(
			'Make sure you have run "bun run dev" at least once to initialize the local database.'
		);
		process.exit(1);
	}
}

export default defineConfig({
	schema: './src/lib/server/db/schema.ts',
	out: './drizzle',
	dialect: 'sqlite',
	dbCredentials: {
		url: getLocalD1Path()
	},
	verbose: true,
	strict: true
});
```

**5.3. Create remote Drizzle config:**

Create `drizzle.config.remote.ts`:

```typescript
import { defineConfig } from 'drizzle-kit';

if (!process.env.CLOUDFLARE_ACCOUNT_ID) throw new Error('CLOUDFLARE_ACCOUNT_ID is not set');
if (!process.env.CLOUDFLARE_DATABASE_ID) throw new Error('CLOUDFLARE_DATABASE_ID is not set');
if (!process.env.CLOUDFLARE_D1_TOKEN) throw new Error('CLOUDFLARE_D1_TOKEN is not set');

export default defineConfig({
	schema: './src/lib/server/db/schema.ts',
	out: './drizzle',
	dialect: 'sqlite',
	driver: 'd1-http',
	dbCredentials: {
		accountId: process.env.CLOUDFLARE_ACCOUNT_ID,
		databaseId: process.env.CLOUDFLARE_DATABASE_ID,
		token: process.env.CLOUDFLARE_D1_TOKEN
	},
	verbose: true,
	strict: true
});
```

**5.4. Update package.json scripts:**

Replace the database scripts in `package.json`:

```json
{
	"scripts": {
		"db:push": "drizzle-kit push --config=drizzle.config.local.ts",
		"db:push:remote": "drizzle-kit push --config=drizzle.config.remote.ts",
		"db:generate": "drizzle-kit generate --config=drizzle.config.local.ts",
		"db:generate:remote": "drizzle-kit generate --config=drizzle.config.remote.ts",
		"db:migrate": "drizzle-kit migrate --config=drizzle.config.local.ts",
		"db:migrate:remote": "drizzle-kit migrate --config=drizzle.config.remote.ts",
		"db:studio": "drizzle-kit studio --config=drizzle.config.local.ts",
		"db:studio:remote": "drizzle-kit studio --config=drizzle.config.remote.ts"
	}
}
```

### Step 6: Generate Better Auth Schema

Generate the authentication tables schema:

```sh
bun run auth:schema
```

This creates `src/lib/server/db/auth.schema.ts` with user, session, account, and verification tables.

### Step 7: Initialize Local Database

Start the dev server to create the local database files:

```sh
bun run dev
```

Press `Ctrl+C` to stop the server after it starts (this creates `.wrangler/state/v3/d1/` directory).

### Step 8: Push Schema to Databases

Push the schema to your **local** database:

```sh
bun run db:push
```

Push the schema to your **remote** database:

```sh
bun run db:push:remote
```

### Step 9: Verify Setup

Check that tables were created in local database:

```sh
bun run db:studio
```

This opens Drizzle Studio in your browser. You should see:

- user
- session
- account
- verification
- task (example table)

### Step 10: Start Development

```sh
bun run dev
```

Visit:

- **Homepage**: http://localhost:5173
- **Auth Demo**: http://localhost:5173/demo/better-auth

## Available Commands

### Development

| Command           | Description                      |
| ----------------- | -------------------------------- |
| `bun run dev`     | Start development server         |
| `bun run build`   | Build for production             |
| `bun run preview` | Preview production build locally |
| `bun run check`   | Run TypeScript type checking     |
| `bun run format`  | Format code with Prettier        |
| `bun run lint`    | Check code formatting            |

### Database (Local)

| Command               | Description                            |
| --------------------- | -------------------------------------- |
| `bun run db:push`     | Push schema changes to local database  |
| `bun run db:studio`   | Open Drizzle Studio for local database |
| `bun run db:generate` | Generate migrations for local database |
| `bun run db:migrate`  | Run migrations on local database       |

### Database (Remote)

| Command                      | Description                             |
| ---------------------------- | --------------------------------------- |
| `bun run db:push:remote`     | Push schema changes to remote database  |
| `bun run db:studio:remote`   | Open Drizzle Studio for remote database |
| `bun run db:generate:remote` | Generate migrations for remote database |
| `bun run db:migrate:remote`  | Run migrations on remote database       |

### Other

| Command               | Description                      |
| --------------------- | -------------------------------- |
| `bun run auth:schema` | Regenerate Better Auth schema    |
| `bun run gen`         | Generate Cloudflare Worker types |

## Making Schema Changes

1. **Edit schema**: Modify `src/lib/server/db/schema.ts`
2. **Update local DB**: `bun run db:push`
3. **Test changes**: `bun run dev`
4. **Update remote DB**: `bun run db:push:remote` (before deployment)

## Project Structure

```
.
├── drizzle.config.local.ts    # Local D1 configuration
├── drizzle.config.remote.ts   # Remote D1 configuration
├── wrangler.jsonc             # Cloudflare Workers config
├── scripts/
│   └── find-local-d1.ts       # Finds local D1 database path
├── src/
│   ├── lib/server/
│   │   ├── auth.ts            # Better Auth configuration
│   │   └── db/
│   │       ├── schema.ts      # Database schema
│   │       ├── auth.schema.ts # Better Auth tables (auto-generated)
│   │       └── index.ts       # Drizzle client
│   └── routes/
│       └── demo/better-auth/  # Auth demo pages
└── .wrangler/state/v3/d1/     # Local D1 database files (auto-generated)
```

## Deployment

### Prerequisites

1. [Cloudflare account](https://dash.cloudflare.com/sign-up)
2. [Wrangler CLI](https://developers.cloudflare.com/workers/wrangler/install-and-update/) installed and authenticated

### Steps

1. **Update remote database schema**:

   ```sh
   bun run db:push:remote
   ```

2. **Build the project**:

   ```sh
   bun run build
   ```

3. **Deploy to Cloudflare Workers**:

   ```sh
   bun run wrangler deploy
   ```

4. **Update environment variables** in Cloudflare Dashboard:
   - Go to your Worker → Settings → Variables
   - Add `BETTER_AUTH_SECRET` and `ORIGIN`

## Troubleshooting

### "No such table: user" Error

This means the local database schema hasn't been pushed:

1. Make sure dev server ran at least once: `bun run dev`
2. Push schema: `bun run db:push`
3. Restart dev server

### "Failed to find local D1 database"

The local database doesn't exist yet:

1. Run `bun run dev` to initialize it
2. Stop the server (Ctrl+C)
3. Run `bun run db:push`

### Environment Variables Not Loaded

Make sure:

1. `.env` file exists (copy from `.env.example`)
2. All required variables are set
3. Restart the dev server after changing `.env`

## Tech Stack

- [SvelteKit](https://kit.svelte.dev/) - Full-stack framework
- [TailwindCSS](https://tailwindcss.com/) - Styling
- [Drizzle ORM](https://orm.drizzle.team/) - Database ORM
- [Cloudflare D1](https://developers.cloudflare.com/d1/) - SQL database
- [Better Auth](https://better-auth.com/) - Authentication
- [Cloudflare Workers](https://workers.cloudflare.com/) - Serverless platform

## License

MIT
