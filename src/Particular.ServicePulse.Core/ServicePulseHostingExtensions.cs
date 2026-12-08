namespace ServicePulse;

using System.Net.Mime;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.FileProviders;

/// <summary>
/// Extensions for hosting ServicePulse within a WebApplication.
/// </summary>
public static class ServicePulseHostingExtensions
{
    /// <summary>
    /// Adds ServicePulse static file serving and configuration endpoint to the WebApplication.
    /// </summary>
    public static void UseServicePulse(this WebApplication app, ServicePulseSettings settings, IFileProvider? overrideFileProvider = null)
    {
        var manifestEmbeddedFileProvider = new ManifestEmbeddedFileProvider(typeof(ServicePulseHostingExtensions).Assembly, "wwwroot");
        IFileProvider fileProvider = overrideFileProvider is null
            ? manifestEmbeddedFileProvider
            : new CompositeFileProvider(overrideFileProvider, manifestEmbeddedFileProvider);

        var defaultFilesOptions = new DefaultFilesOptions { FileProvider = fileProvider };
        app.UseDefaultFiles(defaultFilesOptions);

        // Vite emits content-hashed files under /assets/. Everything else (index.html, ...) must be revalidated so an upgrade is picked up.
        var staticFileOptions = new StaticFileOptions
        {
            FileProvider = fileProvider,
            OnPrepareResponse = ctx =>
            {
                var isHashedAsset = ctx.Context.Request.Path.StartsWithSegments("/assets");
                ctx.Context.Response.Headers.CacheControl = isHashedAsset ? "public, max-age=31536000, immutable" : "no-cache";
            }
        };
        app.UseStaticFiles(staticFileOptions);

        var constantsFile = ConstantsFile.GetContent(settings);

        app.MapGet("/js/app.constants.js", (HttpContext context) =>
        {
            context.Response.ContentType = MediaTypeNames.Text.JavaScript;
            context.Response.Headers.CacheControl = "no-store";
            return constantsFile;
        }).AllowAnonymous();
    }
}
