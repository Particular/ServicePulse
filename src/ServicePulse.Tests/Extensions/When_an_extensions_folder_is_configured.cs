namespace ServicePulse.Tests.Extensions;

using System.Net;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.TestHost;

[TestFixture]
public class When_an_extensions_folder_is_configured
{
    string folder = null!;

    [SetUp]
    public void SetUp() => folder = Directory.CreateTempSubdirectory("sp-extensions").FullName;

    [TearDown]
    public void TearDown() => Directory.Delete(folder, true);

    [Test]
    public async Task Lists_the_folders_that_have_a_script_in_name_order()
    {
        Add("reports", "index.js", "index.css");
        Add("audit tools", "index.js");
        Add("unfinished", "index.css");
        Add(".hidden", "index.js");
        await using var app = await Start(folder);

        var manifest = await app.GetTestClient().GetStringAsync("/extensions.json");

        Assert.That(manifest, Is.EqualTo("""{"extensions":[{"script":"extensions/audit%20tools/index.js","style":null},{"script":"extensions/reports/index.js","style":"extensions/reports/index.css"}]}"""));
    }

    [Test]
    public async Task Serves_extension_files_for_revalidation()
    {
        Add("reports", "index.js");
        await using var app = await Start(folder);

        var response = await app.GetTestClient().GetAsync("/extensions/reports/index.js");

        using (Assert.EnterMultipleScope())
        {
            Assert.That(response.Content.Headers.ContentType?.MediaType, Is.EqualTo("text/javascript"));
            Assert.That(response.Headers.CacheControl?.NoCache, Is.True);
        }
    }

    [Test]
    public async Task Picks_up_an_extension_installed_while_running()
    {
        await using var app = await Start(folder);
        Add("late", "index.js");

        var manifest = await app.GetTestClient().GetStringAsync("/extensions.json");

        Assert.That(manifest, Does.Contain("extensions/late/index.js"));
    }

    [Test]
    public async Task Does_not_serve_files_outside_the_folder()
    {
        await using var app = await Start(Directory.CreateDirectory(Path.Combine(folder, "root")).FullName);
        await File.WriteAllTextAsync(Path.Combine(folder, "secret.js"), "secret");

        var response = await app.GetTestClient().GetAsync("/extensions/%2e%2e%2fsecret.js");

        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.NotFound));
    }

    [Test]
    public async Task Has_no_manifest_when_the_folder_does_not_exist()
    {
        await using var app = await Start(Path.Combine(folder, "missing"));

        var response = await app.GetTestClient().GetAsync("/extensions.json");

        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.NotFound));
    }

    void Add(string extension, params string[] files)
    {
        var path = Directory.CreateDirectory(Path.Combine(folder, extension)).FullName;
        foreach (var file in files)
        {
            File.WriteAllText(Path.Combine(path, file), "");
        }
    }

    static async Task<WebApplication> Start(string extensionsPath)
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        var app = builder.Build();
        app.UseServicePulse(new ServicePulseSettings
        {
            ServiceControlUrl = "http://localhost:33333/api/",
            MonitoringUrl = null,
            DefaultRoute = "/dashboard",
            ShowPendingRetry = false,
            IsIntegrated = false,
            ExtensionsPath = extensionsPath
        });
        await app.StartAsync();
        return app;
    }
}
