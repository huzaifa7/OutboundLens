// Writes the large workspace the lifecycle tests scan (spec: Assumptions, "large repository"): at least
// 5,000 source files across at least 50 projects, so that a scan lasts several seconds. Everything is
// made up; every host ends in `.invalid`. Run directly (`node generate.mjs <folder>`) or imported.
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

export const PROJECTS = 50;
export const FILES_PER_PROJECT = 25;

const classFile = (project, n) => `using System.Net.Http;

namespace ${project};

public sealed class Client${String(n)}
{
    private readonly HttpClient http = new() { BaseAddress = new Uri("https://api${String(n)}.${project.toLowerCase()}.invalid/") };

    public Task<string> GetAsync(string id) => http.GetStringAsync($"items/{id}");
}
`;

/** Writes the fixture into `folder` unless it is already complete there; returns the folder. */
export function generateLifecycleFixture(folder, { projects = PROJECTS, files = FILES_PER_PROJECT } = {}) {
  const marker = join(folder, '.generated');
  if (existsSync(marker)) return folder;
  for (let p = 0; p < projects; p++) {
    const name = `Svc${String(p).padStart(3, '0')}`;
    const dir = join(folder, 'src', name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, `${name}.csproj`),
      '<Project Sdk="Microsoft.NET.Sdk.Web"><PropertyGroup><TargetFramework>net10.0</TargetFramework></PropertyGroup></Project>\n',
    );
    writeFileSync(
      join(dir, 'appsettings.json'),
      JSON.stringify({
        ConnectionStrings: { Main: `Server=db${String(p)}.invalid;Database=${name};User Id=app;Password=fake` },
        Services: { Orders: { BaseUrl: `https://orders${String(p)}.invalid/` } },
      }),
    );
    for (let n = 0; n < files; n++) {
      writeFileSync(join(dir, `Client${String(n)}.cs`), classFile(name, n));
    }
  }
  writeFileSync(marker, `${String(projects)} projects, ${String(projects * (files + 2))} files\n`);
  return folder;
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replaceAll('\\', '/').split('/').pop())) {
  const folder = process.argv[2];
  if (!folder) throw new Error('usage: node generate.mjs <folder>');
  generateLifecycleFixture(folder);
}
