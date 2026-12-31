namespace ServicePulse;

using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.FileProviders;

// An extension is a subfolder with an index.js and an optional index.css. See docs/frontend/extensions.md.
static class ExtensionsFolder
{
    public static void UseExtensions(this WebApplication app, string? path)
    {
        if (!Directory.Exists(path))
        {
            return;
        }

        var root = Path.GetFullPath(path);

        app.UseStaticFiles(new StaticFileOptions
        {
            FileProvider = new PhysicalFileProvider(root),
            RequestPath = "/extensions",
            // Makes browsers revalidate, so that an updated extension is picked up.
            OnPrepareResponse = context => context.Context.Response.Headers.CacheControl = "no-cache"
        });

        // Listed on each request, so that installing an extension does not need a restart.
        app.MapGet("/extensions.json", (HttpContext context) =>
        {
            context.Response.Headers.CacheControl = "no-cache";
            return Results.Json(new Manifest(List(root)), JsonSerializerOptions.Web);
        }).AllowAnonymous();
    }

    static IEnumerable<Entry> List(string root) =>
        new DirectoryInfo(root).EnumerateDirectories()
            // PhysicalFileProvider does not serve names that start with a dot.
            .Where(folder => !folder.Name.StartsWith('.') && File.Exists(Path.Combine(folder.FullName, "index.js")))
            .OrderBy(folder => folder.Name, StringComparer.Ordinal)
            .Select(folder =>
            {
                var url = $"extensions/{Uri.EscapeDataString(folder.Name)}";
                var style = File.Exists(Path.Combine(folder.FullName, "index.css")) ? $"{url}/index.css" : null;
                return new Entry($"{url}/index.js", style);
            })
            .ToArray();

    record Manifest(IEnumerable<Entry> Extensions);

    record Entry(string Script, string? Style);
}
