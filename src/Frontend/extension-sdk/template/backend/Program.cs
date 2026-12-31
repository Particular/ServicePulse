// A sample extension backend. It accepts the same tokens as ServiceControl and applies its own rules.
using System.Collections.Concurrent;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;

var builder = WebApplication.CreateBuilder(args);
var configuration = builder.Configuration;

// On unless it is explicitly turned off, to match a ServiceControl without authentication.
var authenticationEnabled = configuration.GetValue("Authentication:Enabled", true);
var writeRole = configuration["Authentication:WriteRole"];

if (authenticationEnabled)
{
    builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(options =>
    {
        // Use the values of ServiceControl's Authentication.Authority and Authentication.Audience.
        options.Authority = Required("Authentication:Authority");
        options.Audience = Required("Authentication:Audience");
        options.RequireHttpsMetadata = configuration.GetValue("Authentication:RequireHttpsMetadata", true);
        options.MapInboundClaims = false;
    });
}

builder.Services.AddAuthorization(options =>
{
    var signedIn = authenticationEnabled
        ? new AuthorizationPolicyBuilder().RequireAuthenticatedUser().Build()
        : new AuthorizationPolicyBuilder().RequireAssertion(_ => true).Build();

    options.FallbackPolicy = signedIn;
    options.AddPolicy("write", policy =>
    {
        policy.Combine(signedIn);
        if (authenticationEnabled && !string.IsNullOrEmpty(writeRole))
        {
            policy.RequireClaim("roles", writeRole);
        }
    });
});

// The addresses ServicePulse is opened on.
var allowedOrigins = configuration.GetSection("AllowedOrigins").Get<string[]>() ?? [];
builder.Services.AddCors(options => options.AddDefaultPolicy(policy => policy.WithOrigins(allowedOrigins).WithHeaders("Authorization", "Content-Type").WithMethods("GET", "POST")));

var app = builder.Build();

app.UseCors();
if (authenticationEnabled)
{
    app.UseAuthentication();
}
app.UseAuthorization();

var notes = new ConcurrentQueue<Note>(); // Kept in memory; a real backend would use a database.

app.MapGet("/notes", () => notes.ToArray());
app.MapPost("/notes", (NewNote note, HttpContext context) =>
{
    var author = context.User.FindFirst("preferred_username")?.Value ?? context.User.FindFirst("sub")?.Value ?? "anonymous";
    notes.Enqueue(new Note(note.Endpoint, note.Text, author));
    return Results.NoContent();
}).RequireAuthorization("write");

app.Run();

string Required(string key) => configuration[key] is { Length: > 0 } value ? value : throw new InvalidOperationException($"{key} is required");

record NewNote(string Endpoint, string Text);

record Note(string Endpoint, string Text, string Author);
