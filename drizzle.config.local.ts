import { defineConfig } from 'drizzle-kit';
import { execSync } from 'child_process';

// Dynamically find the local D1 database path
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

// Config for LOCAL D1 database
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
